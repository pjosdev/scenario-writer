// The Hono app behind /api/* and /mcp: the JSON API for the app, the read-only agent API and MCP,
// media on R2, data in D1. The web app's pages are served by TanStack Start (see src/server.ts).
//
// Access model: users belong to projects (owner | editor). Every route that touches a project,
// entity or media file checks membership (server/access.ts); anything you're not a member of is a 404.
import { Hono } from "hono";

import type { ApiEnv } from "./hono-types";
import { installMiddleware } from "./middleware";
import { registerAgentRoutes } from "./routes/agent-routes";
import { registerAuthRoutes } from "./routes/auth-routes";
import { registerEntityRoutes } from "./routes/entity-routes";
import { registerMcpRoute } from "./routes/mcp-route";
import { registerMediaRoutes } from "./routes/media-routes";
import { registerMemberRoutes } from "./routes/member-routes";
import { registerProjectRoutes } from "./routes/project-routes";
import { registerShortcutRoutes } from "./routes/shortcut-routes";
import { registerTokenRoutes } from "./routes/token-routes";
import { registerTypeRoutes } from "./routes/type-routes";

const apiApp = new Hono<ApiEnv>();

installMiddleware(apiApp);

registerAuthRoutes(apiApp);
registerShortcutRoutes(apiApp);
registerTokenRoutes(apiApp);
registerProjectRoutes(apiApp);
registerTypeRoutes(apiApp);
registerMemberRoutes(apiApp);
registerEntityRoutes(apiApp);
registerMediaRoutes(apiApp);
registerAgentRoutes(apiApp);
registerMcpRoute(apiApp);

// Anything else under /api is a JSON 404 (not the web app's HTML).
apiApp.all("/api/*", (context) => context.json({ error: "not found" }, 404));

export default apiApp;
