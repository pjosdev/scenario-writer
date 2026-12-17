// Helpers for calling the API the way the web app and agents do.
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";

import apiApp from "../server/api-app";
import { hashPassword } from "../server/password";

export const TEST_ORIGIN = "https://writer.test";

type ApiRequestOptions = {
  method?: string;
  json?: unknown;
  formData?: FormData;
  sessionCookie?: string;
  bearerToken?: string;
  headers?: Record<string, string>;
};

/** Send one request to the API app, as the browser (session cookie) or an agent (bearer token). */
export async function callApi(path: string, options: ApiRequestOptions = {}) {
  const headers = new Headers(options.headers);
  // The app's own pages always send their origin; hono/csrf checks it on form-style requests.
  headers.set("Origin", TEST_ORIGIN);

  let body: BodyInit | undefined;
  if (options.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.json);
  }
  if (options.formData !== undefined) {
    body = options.formData;
  }

  if (options.sessionCookie) {
    headers.set("Cookie", options.sessionCookie);
  }
  if (options.bearerToken) {
    headers.set("Authorization", `Bearer ${options.bearerToken}`);
  }

  let method = options.method;
  if (!method) {
    method = body === undefined ? "GET" : "POST";
  }

  const request = new Request(`${TEST_ORIGIN}${path}`, { method, headers, body });
  const executionContext = createExecutionContext();
  const response = await apiApp.fetch(request, env, executionContext);
  await waitOnExecutionContext(executionContext);
  return response;
}

/** Create an account directly in the database, the way `bun run set-password` does. */
export async function createUser(email: string, password: string) {
  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  await env.DB.prepare(
    "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, NULL, ?, ?)",
  )
    .bind(userId, email, passwordHash, Date.now())
    .run();
  return userId;
}

/** Sign in and return the session cookie ("sw_session=...") to send with later requests. */
export async function signIn(email: string, password: string) {
  const response = await callApi("/api/auth/login", { json: { email, password } });
  if (response.status !== 200) {
    throw new Error(`Sign-in failed with status ${response.status}`);
  }
  const setCookieHeader = response.headers.get("Set-Cookie") ?? "";
  const sessionCookie = setCookieHeader.split(";")[0];
  if (!sessionCookie) {
    throw new Error("Sign-in response had no session cookie");
  }
  return sessionCookie;
}

/** A new account, signed in. */
export async function createSignedInUser(email: string) {
  const password = "correct horse battery staple";
  const userId = await createUser(email, password);
  const sessionCookie = await signIn(email, password);
  return { userId, email, password, sessionCookie };
}

/** A TipTap paragraph containing a chip that links to another entity. */
export function paragraphWithMention(entity: { id: string; type: string; name: string }) {
  return {
    type: "paragraph",
    content: [
      {
        type: "entityMention",
        attrs: { id: entity.id, type: entity.type, label: entity.name, relation: null },
      },
      { type: "text", text: " walks in." },
    ],
  };
}

/** Call one MCP method with a bearer token and return the JSON-RPC result. */
export async function callMcp(bearerToken: string, method: string, params?: unknown) {
  const response = await callApi("/mcp", {
    bearerToken,
    json: { jsonrpc: "2.0", id: 1, method, params },
  });
  return (await response.json()) as {
    result?: { tools?: { name: string }[]; content?: { text: string }[]; isError?: boolean };
    error?: { code: number; message: string };
  };
}
