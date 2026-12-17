import { defineConfig } from "drizzle-kit";

// Only used for `drizzle-kit generate`; the SQL lands in server/migrations,
// which wrangler applies to D1 (`bun run db:migrate:local` / `db:migrate:remote`).
export default defineConfig({
  dialect: "sqlite",
  schema: "./server/schema.ts",
  out: "./server/migrations",
});
