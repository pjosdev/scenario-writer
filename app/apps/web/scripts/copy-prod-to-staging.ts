// Replace everything in staging with a copy of production: the D1 database and the media files.
//   bun run db:copy-prod-to-staging
//
// Production is only read. Staging's tables are dropped and rebuilt from a production export, so the
// migration history matches production too. Staging gets production's users (projects belong to
// them) but none of its sessions, agent tokens or upload links: nothing signed in on production
// works on staging. Set a staging password with `bun run set-password <email> --staging`.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PRODUCTION_DATABASE = "scenario-writer";
const STAGING_DATABASE = "scenario-writer-staging";
const PRODUCTION_BUCKET = "scenario-writer-media";
const STAGING_BUCKET = "scenario-writer-media-staging";

// Always read wrangler.jsonc itself: after `vite build`, wrangler would otherwise follow the
// generated config for whichever environment was built last.
const CONFIG_ARGUMENTS = ["--config", "wrangler.jsonc"];

/** Run wrangler and return what it printed. Stops the script if wrangler fails. */
async function runWrangler(wranglerArguments: string[]) {
  const wranglerProcess = Bun.spawn(
    ["bunx", "wrangler", ...wranglerArguments, ...CONFIG_ARGUMENTS],
    {
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const output = await new Response(wranglerProcess.stdout).text();
  const errorOutput = await new Response(wranglerProcess.stderr).text();
  const exitCode = await wranglerProcess.exited;
  if (exitCode !== 0) {
    console.error(errorOutput || output);
    throw new Error(`wrangler ${wranglerArguments.slice(0, 3).join(" ")} failed`);
  }
  return output;
}

// The tables whose rows are copied, parents before children. D1 imports a file in chunks, so a row
// can't arrive before the row it points at (an entity before its project), even with foreign key
// checks deferred. Every production table must be in one of these two lists.
const COPIED_TABLES_PARENTS_FIRST = [
  "d1_migrations",
  "users",
  "projects",
  "project_members",
  "entity_types",
  "entities",
  "links",
  "media",
  "invites",
];

// Credentials and rate-limit state stay behind: staging gets its own.
const SKIPPED_TABLES = ["sessions", "api_tokens", "upload_links", "login_attempts"];

type QueryRow = Record<string, unknown>;

/** Run one SQL query against a remote D1 database and return its rows. */
async function queryDatabase(databaseName: string, environmentArguments: string[], sql: string) {
  const output = await runWrangler([
    "d1",
    "execute",
    databaseName,
    "--remote",
    ...environmentArguments,
    "--json",
    "--command",
    sql,
  ]);
  const results = JSON.parse(output) as { results: QueryRow[] }[];
  return results[0]?.results ?? [];
}

const LIST_TABLES_SQL =
  "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'";

async function listTables(databaseName: string, environmentArguments: string[]) {
  const tableRows = await queryDatabase(databaseName, environmentArguments, LIST_TABLES_SQL);
  return tableRows.map((tableRow) => String(tableRow.name));
}

/** Stop before touching staging if production has a table this script doesn't know about. */
async function checkEveryProductionTableIsListed() {
  const productionTables = await listTables(PRODUCTION_DATABASE, []);
  const knownTables = new Set([...COPIED_TABLES_PARENTS_FIRST, ...SKIPPED_TABLES]);
  const unknownTables = productionTables.filter((tableName) => !knownTables.has(tableName));
  if (unknownTables.length > 0) {
    throw new Error(
      `Production has tables this script doesn't know: ${unknownTables.join(", ")}. ` +
        "Add each to COPIED_TABLES_PARENTS_FIRST (after the tables it references) or SKIPPED_TABLES.",
    );
  }
}

type ExportFiles = { schemaPath: string; dataPathByTable: Map<string, string> };

/** The whole schema in one file, then each copied table's rows in a file of its own. */
async function exportProduction(workingDirectory: string): Promise<ExportFiles> {
  console.log("Exporting the production database...");
  const exportArguments = ["d1", "export", PRODUCTION_DATABASE, "--remote"];

  const schemaPath = join(workingDirectory, "schema.sql");
  await runWrangler([...exportArguments, "--no-data", "--output", schemaPath]);

  const dataPathByTable = new Map<string, string>();
  for (const tableName of COPIED_TABLES_PARENTS_FIRST) {
    const dataPath = join(workingDirectory, `${tableName}.sql`);
    await runWrangler([
      ...exportArguments,
      "--no-schema",
      "--table",
      tableName,
      "--output",
      dataPath,
    ]);
    dataPathByTable.set(tableName, dataPath);
  }

  return { schemaPath, dataPathByTable };
}

/**
 * Drop every table in staging, so the production export can be imported into an empty database.
 * Children go before parents: dropping a table that points at an already-dropped table fails.
 * Tables this script doesn't know about (from a newer migration) go first.
 */
async function emptyStaging() {
  console.log("Emptying the staging database...");
  const stagingTables = await listTables(STAGING_DATABASE, ["--env", "staging"]);
  if (stagingTables.length === 0) {
    return;
  }

  const childrenFirst = [...SKIPPED_TABLES, ...COPIED_TABLES_PARENTS_FIRST.toReversed()];
  const unknownTables = stagingTables.filter((tableName) => !childrenFirst.includes(tableName));
  const knownTablesInDropOrder = childrenFirst.filter((tableName) =>
    stagingTables.includes(tableName),
  );
  const dropOrder = [...unknownTables, ...knownTablesInDropOrder];

  const dropStatements = dropOrder.map((tableName) => `DROP TABLE IF EXISTS "${tableName}";`);
  await queryDatabase(STAGING_DATABASE, ["--env", "staging"], dropStatements.join(" "));
}

async function executeFileInStaging(sqlFilePath: string) {
  await runWrangler([
    "d1",
    "execute",
    STAGING_DATABASE,
    "--remote",
    "--env",
    "staging",
    "--file",
    sqlFilePath,
    "--yes",
  ]);
}

async function importIntoStaging({ schemaPath, dataPathByTable }: ExportFiles) {
  console.log("Creating the tables in staging...");
  await executeFileInStaging(schemaPath);

  for (const tableName of COPIED_TABLES_PARENTS_FIRST) {
    const dataPath = dataPathByTable.get(tableName);
    if (!dataPath) {
      throw new Error(`No export for ${tableName}`);
    }
    console.log(`Importing ${tableName}...`);
    await executeFileInStaging(dataPath);
  }
}

async function copyMediaFiles(workingDirectory: string) {
  const mediaRows = await queryDatabase(
    PRODUCTION_DATABASE,
    [],
    "SELECT stored_as, mime FROM media ORDER BY created_at",
  );
  console.log(`Copying ${mediaRows.length} media files...`);

  for (const mediaRow of mediaRows) {
    const storedAs = String(mediaRow.stored_as);
    const mime = String(mediaRow.mime);
    const localFilePath = join(workingDirectory, storedAs);

    await runWrangler([
      "r2",
      "object",
      "get",
      `${PRODUCTION_BUCKET}/${storedAs}`,
      "--remote",
      "--file",
      localFilePath,
    ]);
    await runWrangler([
      "r2",
      "object",
      "put",
      `${STAGING_BUCKET}/${storedAs}`,
      "--remote",
      "--file",
      localFilePath,
      "--content-type",
      mime,
    ]);
    console.log(`  ${storedAs}`);
  }
}

// The export holds real data, so it lives in a temporary folder that's deleted at the end.
const workingDirectory = await mkdtemp(join(tmpdir(), "scenario-writer-copy-"));
try {
  await checkEveryProductionTableIsListed();
  const exportFiles = await exportProduction(workingDirectory);
  await emptyStaging();
  await importIntoStaging(exportFiles);
  await copyMediaFiles(workingDirectory);
  console.log("Staging now has a copy of production.");
} finally {
  await rm(workingDirectory, { recursive: true, force: true });
}
