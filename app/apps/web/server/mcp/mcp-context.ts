// What every MCP tool gets to work with, and how tools answer.
import type { Renderer } from "../render";

/** The result of calling the app's own API: whether it succeeded, and the parsed JSON body (or null). */
export type ApiCallResult = { ok: boolean; responseBody: unknown };

/** What a tool call can do: read a fresh snapshot, and (write tokens) call the app's own API as the token's owner. */
export type McpContext = {
  canWrite: boolean;
  loadRenderer: () => Promise<Renderer>;
  callApi: (method: string, path: string, body?: unknown) => Promise<ApiCallResult>;
};

/**
 * Tool arguments exactly as the agent sent them: nothing is checked yet. Every tool converts what it
 * reads explicitly (String(), typeof checks) before using it.
 */
export type ToolArguments = Record<string, any>;

export type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: true;
};

/** A successful tool answer: one block of text (usually markdown). */
export function textResult(text: string): ToolResult {
  return { content: [{ type: "text", text }] };
}

/** A failed tool answer. The agent sees the text and `isError: true`. */
export function errorResult(text: string): ToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

/** The API's error message from a failed call, or a fallback if it didn't send one. */
export function apiErrorOr(responseBody: unknown, fallback: string): string {
  if (typeof responseBody !== "object" || responseBody === null) {
    return fallback;
  }
  if (!("error" in responseBody) || typeof responseBody.error !== "string") {
    return fallback;
  }
  return responseBody.error;
}
