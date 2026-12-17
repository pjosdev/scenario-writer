import type { Context, Hono } from "hono";

import type { Identity } from "./auth";
import type { Env } from "./db";

/** Values the auth middleware stores on each request: who is making it. */
export type ApiVariables = { identity: Identity };

export type ApiEnv = { Bindings: Env; Variables: ApiVariables };

/** The Hono app that serves /api/* and /mcp. */
export type ApiApp = Hono<ApiEnv>;

/** The context every API route handler receives. */
export type ApiContext = Context<ApiEnv>;
