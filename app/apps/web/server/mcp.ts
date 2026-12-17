// Minimal stateless MCP server (Streamable HTTP transport, JSON responses only). Read tools for every
// token; write tools (create/edit projects, types, entities) only for tokens made with write access.
// Add to Claude Code with:
//   claude mcp add --transport http scenario-writer https://<host>/mcp --header "Authorization: Bearer <AGENT_TOKEN>"
//
// The tools themselves live in ./mcp/: tool-definitions (what tools/list shows), read-tools,
// write-tools and image-upload.
import {
  errorResult,
  type McpContext,
  type ToolArguments,
  type ToolResult,
} from "./mcp/mcp-context";
import { runReadTool } from "./mcp/read-tools";
import { isWriteTool, READ_TOOLS, WRITE_GUIDE, WRITE_TOOLS } from "./mcp/tool-definitions";
import { runWriteTool } from "./mcp/write-tools";
import { AGENT_GUIDE } from "./render";

export type { McpContext } from "./mcp/mcp-context";

type RpcParams = { name?: unknown; arguments?: ToolArguments; protocolVersion?: unknown };
type RpcRequest = {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: RpcParams;
};
type RpcResponse = object;

const DEFAULT_PROTOCOL_VERSION = "2025-06-18";

const JSON_RPC_PARSE_ERROR = -32700;
const JSON_RPC_METHOD_NOT_FOUND = -32601;
const JSON_RPC_INVALID_PARAMS = -32602;

async function callTool(
  context: McpContext,
  toolName: unknown,
  toolArguments?: ToolArguments,
): Promise<ToolResult | null> {
  if (isWriteTool(toolName)) {
    if (!context.canWrite) {
      return errorResult("This token is read-only. Create one with write access in the app.");
    }
    return runWriteTool(context, toolName, toolArguments);
  }
  return runReadTool(await context.loadRenderer(), toolName, toolArguments);
}

/** Answers one JSON-RPC request. Notifications (no id) get no answer: null. */
async function handleOneRequest(
  request: RpcRequest,
  context: McpContext,
): Promise<RpcResponse | null> {
  const requestId = request.id ?? null;

  function reply(result: object) {
    return { jsonrpc: "2.0", id: requestId, result };
  }

  function rpcError(code: number, message: string) {
    return { jsonrpc: "2.0", id: requestId, error: { code, message } };
  }

  const isNotification = request.id === undefined || request.method?.startsWith("notifications/");
  if (isNotification) {
    return null;
  }

  switch (request.method) {
    case "initialize": {
      let instructions = `Read-only access. ${AGENT_GUIDE}`;
      if (context.canWrite) {
        instructions = AGENT_GUIDE + WRITE_GUIDE;
      }
      return reply({
        protocolVersion: request.params?.protocolVersion ?? DEFAULT_PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "scenario-writer", version: "0.1.0" },
        instructions,
      });
    }

    case "ping":
      return reply({});

    case "tools/list": {
      let tools: object[] = READ_TOOLS;
      if (context.canWrite) {
        tools = [...READ_TOOLS, ...WRITE_TOOLS];
      }
      return reply({ tools });
    }

    case "tools/call": {
      const toolName = request.params?.name;
      const toolResult = await callTool(context, toolName, request.params?.arguments);
      if (!toolResult) {
        return rpcError(JSON_RPC_INVALID_PARAMS, `Unknown tool: ${String(toolName)}`);
      }
      return reply(toolResult);
    }

    default:
      return rpcError(JSON_RPC_METHOD_NOT_FOUND, `Method not found: ${request.method}`);
  }
}

/** Accepted, nothing to send back (only notifications were posted). */
function acceptedWithoutBody() {
  return new Response(null, { status: 202 });
}

export async function handleMcp(request: Request, context: McpContext) {
  if (request.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
  }

  let body: RpcRequest | RpcRequest[];
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: JSON_RPC_PARSE_ERROR, message: "Parse error" } },
      { status: 400 },
    );
  }

  // Batches run in order, so a write is visible to the calls after it.
  if (Array.isArray(body)) {
    const responses: RpcResponse[] = [];
    for (const batchedRequest of body) {
      const response = await handleOneRequest(batchedRequest, context);
      if (response) {
        responses.push(response);
      }
    }
    if (responses.length === 0) {
      return acceptedWithoutBody();
    }
    return Response.json(responses);
  }

  const response = await handleOneRequest(body, context);
  if (!response) {
    return acceptedWithoutBody();
  }
  return Response.json(response);
}
