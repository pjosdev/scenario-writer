// The request pipeline every /api/* and /mcp request goes through, in this order:
// CSRF check, no-store caching, then sign-in (session cookie, desktop session token or agent token).
import { getCookie } from "hono/cookie";
import { csrf } from "hono/csrf";

import { identify, SESSION_COOKIE } from "./auth";
import { getDb } from "./db";
import type { ApiApp } from "./hono-types";

const PUBLIC_ROUTES = new Set([
  "POST /api/auth/register",
  "POST /api/auth/login",
  "POST /api/auth/token",
]);
const UPLOAD_LINK_PATH = /^\/api\/upload\/[^/]+$/;

const PROJECT_TYPES_PATH = /^\/api\/projects\/[^/]+\/types(\/[^/]+)?$/;
const ENTITY_PATH = /^\/api\/entities\/[^/]+$/;
const ENTITY_UPLOAD_PATH = /^\/api\/entities\/[^/]+\/(media|upload-links)$/;

/** Routes anyone can call without signing in. */
function isPublic(method: string, path: string) {
  if (PUBLIC_ROUTES.has(`${method} ${path}`)) {
    return true;
  }
  return method === "POST" && UPLOAD_LINK_PATH.test(path);
}

// Agent tokens may read the agent API, MCP, and media files. Write tokens can also create projects,
// edit types and entities, and upload to an entity's gallery (what the MCP write tools use), but never
// touch tokens or people, delete media, or rename/delete a project.
function isAgentAllowed(method: string, path: string, canWrite: boolean) {
  if (path === "/mcp") {
    return true;
  }
  const isAgentApiOrMedia = path.startsWith("/api/agent") || path.startsWith("/api/media/");
  if (method === "GET" && isAgentApiOrMedia) {
    return true;
  }
  if (!canWrite) {
    return false;
  }
  return isAgentWriteAllowed(method, path);
}

/** What a write token may do on top of reading. */
function isAgentWriteAllowed(method: string, path: string) {
  const isCreateProjectOrEntity = path === "/api/projects" || path === "/api/entities";
  if (method === "POST" && isCreateProjectOrEntity) {
    return true;
  }
  const typeMethods = ["GET", "POST", "PATCH", "PUT", "DELETE"];
  if (typeMethods.includes(method) && PROJECT_TYPES_PATH.test(path)) {
    return true;
  }
  const entityMethods = ["GET", "PATCH", "DELETE"];
  if (entityMethods.includes(method) && ENTITY_PATH.test(path)) {
    return true;
  }
  if (method === "POST" && ENTITY_UPLOAD_PATH.test(path)) {
    return true;
  }
  return false;
}

export function installMiddleware(app: ApiApp) {
  app.use("*", async (context, next) => {
    const key = context.req.header("cf-connecting-ip") ?? "local";
    const limiter =
      context.req.path === "/api/auth/register" ? context.env.SIGNUPS : context.env.REQUESTS;
    if (limiter && !(await limiter.limit({ key })).success) {
      return context.json({ error: "Too many requests. Try again in a minute." }, 429);
    }
    return next();
  });
  // Reject form-style cross-site writes (the session cookie would ride along on those). Upload links are
  // exempt: they're used from the command line, carry no cookie, and the unguessable link is the credential.
  const csrfCheck = csrf();
  app.use("/api/*", (context, next) => {
    const isUploadLink = context.req.path.startsWith("/api/upload/");
    if (isUploadLink) {
      return next();
    }
    return csrfCheck(context, next);
  });

  app.use("/api/*", async (context, next) => {
    await next();
    if (!context.res.headers.has("Cache-Control")) {
      context.res.headers.set("Cache-Control", "no-store");
    }
  });

  app.use("*", async (context, next) => {
    const path = context.req.path;
    const isApiOrMcp = path.startsWith("/api/") || path === "/mcp";
    if (!isApiOrMcp) {
      return next();
    }
    if (isPublic(context.req.method, path)) {
      return next();
    }

    const identity = await identify(
      getDb(context.env),
      getCookie(context, SESSION_COOKIE),
      context.req.header("Authorization"),
    );
    if (!identity) {
      return context.json({ error: "unauthorized" }, 401);
    }
    const isAgentOutsideItsScope =
      identity.kind === "agent" && !isAgentAllowed(context.req.method, path, identity.canWrite);
    if (isAgentOutsideItsScope) {
      return context.json({ error: "unauthorized" }, 401);
    }

    context.set("identity", identity);
    return next();
  });
}
