import { drizzle } from "drizzle-orm/d1";

import * as schema from "./schema";

// No secrets needed: passwords, sessions, invites and agent tokens all live (hashed) in D1.
export type Env = {
  DB: D1Database;
  REQUESTS?: RateLimit;
  SIGNUPS?: RateLimit;
  MEDIA: R2Bucket;
};

export const getDb = (env: Env) => drizzle(env.DB, { schema });
export type Db = ReturnType<typeof getDb>;
