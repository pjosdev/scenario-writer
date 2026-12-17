// The signed-in person's shortcut letters, so every client (web, desktop) uses the same ones.
// Agents can't reach these routes (see middleware.ts).
import { sanitizeShortcutLetters } from "@workspace/shared/shortcuts";
import { eq } from "drizzle-orm";

import { getDb } from "../db";
import type { ApiApp } from "../hono-types";
import { currentUserId, readJsonBodyOrEmpty } from "../http-helpers";
import { users } from "../schema";

export function registerShortcutRoutes(app: ApiApp) {
  app.get("/api/me/shortcuts", async (context) => {
    const user = await getDb(context.env)
      .select({ shortcutLetters: users.shortcutLetters })
      .from(users)
      .where(eq(users.id, currentUserId(context)))
      .get();
    const letters = user?.shortcutLetters ?? {};
    return context.json({ letters });
  });

  // Replaces all of them. Invalid actions and letters, and a letter used twice, are dropped.
  app.put("/api/me/shortcuts", async (context) => {
    const requestBody = (await readJsonBodyOrEmpty(context)) as { letters?: unknown };
    const letters = sanitizeShortcutLetters(requestBody.letters);
    await getDb(context.env)
      .update(users)
      .set({ shortcutLetters: letters })
      .where(eq(users.id, currentUserId(context)));
    return context.json({ letters });
  });
}
