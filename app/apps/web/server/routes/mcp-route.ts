// The MCP endpoint. Write tools call this same app in-process, as the token's owner, so they get
// exactly the checks, link syncing and validation the app's own requests do (and the agent scope
// check in middleware.ts still applies).
import { rendererForRequest } from "../agent-renderer";
import type { ApiApp, ApiContext } from "../hono-types";
import { requestOrigin } from "../http-helpers";
import { handleMcp } from "../mcp";

/** A request to this app's own API, signed in with the same bearer token as the MCP call. */
function buildInternalRequest(context: ApiContext, method: string, path: string, body: unknown) {
  const origin = requestOrigin(context);

  // FormData (uploads) sets its own multipart Content-Type; everything else is JSON.
  const isFormData = body instanceof FormData;
  const headers: Record<string, string> = {
    Authorization: context.req.header("Authorization") ?? "",
    Origin: origin,
  };
  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }

  let requestBody: BodyInit | undefined = undefined;
  if (body instanceof FormData) {
    requestBody = body;
  } else if (body !== undefined) {
    requestBody = JSON.stringify(body);
  }

  return new Request(`${origin}${path}`, { method, headers, body: requestBody });
}

async function readJsonOrNull(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export function registerMcpRoute(app: ApiApp) {
  app.all("/mcp", (context) =>
    handleMcp(context.req.raw, {
      canWrite: context.get("identity").canWrite,
      loadRenderer: () => rendererForRequest(context),
      callApi: async (method, path, body) => {
        const internalRequest = buildInternalRequest(context, method, path, body);
        const response = await app.fetch(internalRequest, context.env, context.executionCtx);
        return { ok: response.ok, responseBody: await readJsonOrNull(response) };
      },
    }),
  );
}
