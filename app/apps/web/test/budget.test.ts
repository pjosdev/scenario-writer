import { env } from "cloudflare:workers";
import { expect, it } from "vitest";

import { reserveUpload } from "../server/budget";

it("bounds cumulative file uploads per account and across accounts", async () => {
  const mib = 1024 * 1024;
  expect(await reserveUpload(env.DB, "one", 128 * mib)).toBe(true);
  expect(await reserveUpload(env.DB, "one", 1)).toBe(false);
  expect(
    await env.DB.prepare("SELECT used FROM upload_budget WHERE id='total'").first("used"),
  ).toBe(128 * mib);
  await env.DB.prepare("UPDATE upload_budget SET used=2147483648 WHERE id='total'").run();
  expect(await reserveUpload(env.DB, "two", 1)).toBe(false);
});
