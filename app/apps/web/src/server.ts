// The Worker's entry point. API and MCP requests go to the Hono app (server/), every other request
// goes to TanStack Start, which serves the web app.
import startHandler from "@tanstack/react-start/server-entry";

import apiApp from "../server/api-app";
import type { Env } from "../server/db";

function isApiRequest(pathname: string) {
  if (pathname === "/mcp") {
    return true;
  }
  return pathname.startsWith("/api/");
}

export default {
  fetch(request, env, executionContext) {
    const url = new URL(request.url);
    if (isApiRequest(url.pathname)) {
      return apiApp.fetch(request, env, executionContext);
    }
    return startHandler.fetch(request);
  },
} satisfies ExportedHandler<Env>;
