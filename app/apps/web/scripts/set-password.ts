// Create an account, or set a new password for an existing one (which signs it out everywhere).
//   bun run set-password you@example.com             -> local dev database
//   bun run set-password you@example.com --staging   -> staging (staging.writer.pjos.dev)
//   bun run set-password you@example.com --remote    -> the deployed app (writer.pjos.dev)
// The password is typed at a hidden prompt, never passed as an argument.
import { hashPassword } from "../server/password";

const MIN_PASSWORD_LENGTH = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const commandLineArguments = process.argv.slice(2);
const emailArgument = commandLineArguments.find((argument) => !argument.startsWith("--"));
const email = emailArgument?.trim().toLowerCase();
const isRemote = commandLineArguments.includes("--remote");
const isStaging = commandLineArguments.includes("--staging");

if (!email || !EMAIL_PATTERN.test(email)) {
  console.error("Usage: bun run set-password <email> [--staging | --remote]");
  process.exit(1);
}
if (isRemote && isStaging) {
  console.error("Pick one: --staging or --remote.");
  process.exit(1);
}

/** Read a line from the terminal without echoing it. Leaves stdin open for the next prompt. */
function readHiddenLine(label: string) {
  return new Promise<string>((resolve) => {
    process.stdout.write(label);
    process.stdin.setRawMode(true);
    process.stdin.resume();

    let typedText = "";

    function handleKeystrokes(chunk: Buffer) {
      for (const character of chunk.toString("utf8")) {
        const isEnter = character === "\r" || character === "\n";
        if (isEnter) {
          process.stdin.off("data", handleKeystrokes);
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdout.write("\n");
          resolve(typedText);
          return;
        }

        const isCtrlC = character === "\u0003";
        if (isCtrlC) {
          process.exit(130);
        }

        const isBackspace = character === "\u007f";
        if (isBackspace) {
          typedText = typedText.slice(0, -1);
        } else {
          typedText += character;
        }
      }
    }

    process.stdin.on("data", handleKeystrokes);
  });
}

const password = await readHiddenLine("Password: ");
if (password.length < MIN_PASSWORD_LENGTH) {
  console.error(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  process.exit(1);
}

const passwordAgain = await readHiddenLine("Again: ");
if (passwordAgain !== password) {
  console.error("Those didn't match.");
  process.exit(1);
}

/** A SQL string literal: wrapped in single quotes, with single quotes doubled. */
function sqlString(value: string) {
  return `'${value.replace(/'/g, "''")}'`;
}

const passwordHashLiteral = sqlString(await hashPassword(password));
const emailLiteral = sqlString(email);
const upsertUserSql = `INSERT INTO users (id, email, name, password_hash, created_at) VALUES (${sqlString(crypto.randomUUID())}, ${emailLiteral}, NULL, ${passwordHashLiteral}, ${Date.now()}) ON CONFLICT(email) DO UPDATE SET password_hash = ${passwordHashLiteral};`;
const signOutEverywhereSql = `DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ${emailLiteral});`;
const sql = `${upsertUserSql} ${signOutEverywhereSql}`;

// Which database to write to. --config makes wrangler read wrangler.jsonc itself, not the
// generated config from the last `vite build`.
let targetArguments = ["scenario-writer", "--local"];
let whereLabel = "local";
if (isRemote) {
  targetArguments = ["scenario-writer", "--remote"];
  whereLabel = "deployed app";
}
if (isStaging) {
  targetArguments = ["scenario-writer-staging", "--remote", "--env", "staging"];
  whereLabel = "staging";
}

const wranglerProcess = Bun.spawn(
  [
    "bunx",
    "wrangler",
    "d1",
    "execute",
    ...targetArguments,
    "--config",
    "wrangler.jsonc",
    "--command",
    sql,
    "--yes",
  ],
  { stdout: "pipe", stderr: "pipe" },
);
const exitCode = await wranglerProcess.exited;
if (exitCode !== 0) {
  console.error(await new Response(wranglerProcess.stderr).text());
  process.exit(1);
}

console.log(`Password set for ${email} (${whereLabel}). Any existing sessions were signed out.`);
