// Agent tokens, managed from the app. Agents themselves can never reach these routes.
import { and, desc, eq } from "drizzle-orm";

import { createApiToken } from "../auth";
import { getDb } from "../db";
import type { ApiApp } from "../hono-types";
import { currentUserId, readJsonBodyOrEmpty, requestOrigin } from "../http-helpers";
import { apiTokens } from "../schema";

export function registerTokenRoutes(app: ApiApp) {
  app.get("/api/tokens", async (context) => {
    const tokens = await getDb(context.env)
      .select({
        id: apiTokens.id,
        name: apiTokens.name,
        canWrite: apiTokens.canWrite,
        createdAt: apiTokens.createdAt,
        lastUsedAt: apiTokens.lastUsedAt,
      })
      .from(apiTokens)
      .where(eq(apiTokens.userId, currentUserId(context)))
      .orderBy(desc(apiTokens.createdAt))
      .all();
    return context.json(tokens);
  });

  app.post("/api/tokens", async (context) => {
    const requestBody = (await readJsonBodyOrEmpty(context)) as {
      name?: unknown;
      canWrite?: unknown;
    };
    let tokenName = "Agent";
    if (typeof requestBody.name === "string") {
      tokenName = requestBody.name.trim();
    }
    const canWrite = requestBody.canWrite === true;
    const { id, token } = await createApiToken(
      getDb(context.env),
      currentUserId(context),
      tokenName,
      canWrite,
    );
    // The desktop app doesn't know the server's address, so it's sent with the token.
    const mcpUrl = `${requestOrigin(context)}/mcp`;
    return context.json({ id, token, mcpUrl }, 201); // the only time the raw token is ever returned
  });

  app.delete("/api/tokens/:id", async (context) => {
    await getDb(context.env)
      .delete(apiTokens)
      .where(
        and(
          eq(apiTokens.id, context.req.param("id")),
          eq(apiTokens.userId, currentUserId(context)),
        ),
      );
    return context.json({ ok: true });
  });
}
