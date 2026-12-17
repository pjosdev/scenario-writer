// Accounts: email + password (PBKDF2), server-side sessions in an HttpOnly cookie, per-IP/per-email
// lockout, and per-user agent tokens (read-only unless made with write access).
// Accounts are made with `bun run set-password`.
import { and, eq, gt, sql } from "drizzle-orm";

import type { Db } from "./db";
import { apiTokens, loginAttempts, sessions, users, type User } from "./schema";
import { randomToken, sha256Hex } from "./tokens";

export { verifyPassword } from "./password";

export const SESSION_COOKIE = "sw_session";
export const SESSION_DAYS = 30;
const ONE_DAY_MS = 86_400_000;

/** `canWrite` is always true for people; for agents it comes from the token. */
export type Identity = {
  kind: "user" | "agent";
  canWrite: boolean;
  user: Pick<User, "id" | "email" | "name">;
};

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

// ---------- sessions ----------

export async function createSession(db: Db, userId: string) {
  const token = randomToken();
  const now = Date.now();
  await db.insert(sessions).values({
    tokenHash: await sha256Hex(token),
    userId,
    expiresAt: new Date(now + SESSION_DAYS * ONE_DAY_MS),
    createdAt: new Date(now),
  });
  return token;
}

export async function deleteSession(db: Db, token: string | undefined) {
  if (!token) {
    return;
  }
  await db.delete(sessions).where(eq(sessions.tokenHash, await sha256Hex(token)));
}

const userColumns = { id: users.id, email: users.email, name: users.name };

/** The token from an `Authorization: Bearer <token>` header, if there is one. */
export function readBearerToken(authorizationHeader: string | undefined) {
  if (!authorizationHeader?.startsWith("Bearer ")) {
    return undefined;
  }
  return authorizationHeader.slice("Bearer ".length).trim();
}

/**
 * Who is making this request:
 * - the web app sends its session in a cookie,
 * - the desktop app sends its session as a bearer token (cookies don't work from Electron),
 * - agents send an agent token as a bearer token.
 */
export async function identify(
  db: Db,
  sessionCookieToken: string | undefined,
  authorizationHeader: string | undefined,
): Promise<Identity | null> {
  if (sessionCookieToken) {
    const cookieIdentity = await identifyBySession(db, sessionCookieToken);
    if (cookieIdentity) {
      return cookieIdentity;
    }
  }

  const bearerToken = readBearerToken(authorizationHeader);
  if (!bearerToken) {
    return null;
  }

  const agentIdentity = await identifyByAgentToken(db, bearerToken);
  if (agentIdentity) {
    return agentIdentity;
  }

  const desktopSessionIdentity = await identifyBySession(db, bearerToken);
  if (desktopSessionIdentity) {
    return desktopSessionIdentity;
  }

  return null;
}

async function identifyBySession(db: Db, sessionToken: string): Promise<Identity | null> {
  const tokenHash = await sha256Hex(sessionToken);
  const sessionRow = await db
    .select({ ...userColumns, expiresAt: sessions.expiresAt })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .get();
  if (!sessionRow) {
    return null;
  }

  // Sliding expiry: anyone who uses the app at least monthly stays signed in.
  const timeLeftMs = sessionRow.expiresAt.getTime() - Date.now();
  const isPastHalfway = timeLeftMs < (SESSION_DAYS / 2) * ONE_DAY_MS;
  if (isPastHalfway) {
    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() + SESSION_DAYS * ONE_DAY_MS) })
      .where(eq(sessions.tokenHash, tokenHash));
  }

  return {
    kind: "user",
    canWrite: true,
    user: { id: sessionRow.id, email: sessionRow.email, name: sessionRow.name },
  };
}

async function identifyByAgentToken(db: Db, bearerToken: string): Promise<Identity | null> {
  const tokenHash = await sha256Hex(bearerToken);
  const tokenRow = await db
    .select({
      ...userColumns,
      lastUsedAt: apiTokens.lastUsedAt,
      tokenId: apiTokens.id,
      canWrite: apiTokens.canWrite,
    })
    .from(apiTokens)
    .innerJoin(users, eq(apiTokens.userId, users.id))
    .where(eq(apiTokens.tokenHash, tokenHash))
    .get();
  if (!tokenRow) {
    return null;
  }

  if (!tokenRow.lastUsedAt || Date.now() - tokenRow.lastUsedAt.getTime() > 60000)
    await db
      .update(apiTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiTokens.id, tokenRow.tokenId));

  return {
    kind: "agent",
    canWrite: tokenRow.canWrite,
    user: { id: tokenRow.id, email: tokenRow.email, name: tokenRow.name },
  };
}

// ---------- lockout ----------

const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES_PER_IP = 20;
const MAX_FAILURES_PER_EMAIL = 5;

function ipAttemptKey(ip: string) {
  return `ip:${ip}`;
}

function emailAttemptKey(email: string) {
  return `email:${email}`;
}

export async function isLockedOut(db: Db, ip: string, email: string) {
  const attemptRows = await db
    .select()
    .from(loginAttempts)
    .where(sql`${loginAttempts.key} in (${ipAttemptKey(ip)}, ${emailAttemptKey(email)})`)
    .all();

  return attemptRows.some((attemptRow) => {
    const isInsideWindow = Date.now() - attemptRow.firstAt.getTime() < LOCKOUT_WINDOW_MS;

    let maxFailures = MAX_FAILURES_PER_EMAIL;
    if (attemptRow.key.startsWith("ip:")) {
      maxFailures = MAX_FAILURES_PER_IP;
    }

    return isInsideWindow && attemptRow.count >= maxFailures;
  });
}

export async function recordFailure(db: Db, ip: string, email: string) {
  const now = new Date();

  for (const attemptKey of [ipAttemptKey(ip), emailAttemptKey(email)]) {
    const attemptRow = await db
      .select()
      .from(loginAttempts)
      .where(eq(loginAttempts.key, attemptKey))
      .get();

    const windowHasEnded =
      attemptRow !== undefined && now.getTime() - attemptRow.firstAt.getTime() >= LOCKOUT_WINDOW_MS;
    const startsNewWindow = attemptRow === undefined || windowHasEnded;

    if (startsNewWindow) {
      await db
        .insert(loginAttempts)
        .values({ key: attemptKey, count: 1, firstAt: now })
        .onConflictDoUpdate({ target: loginAttempts.key, set: { count: 1, firstAt: now } });
    } else {
      await db
        .update(loginAttempts)
        .set({ count: attemptRow.count + 1 })
        .where(eq(loginAttempts.key, attemptKey));
    }
  }
}

export async function clearFailures(db: Db, email: string) {
  await db.delete(loginAttempts).where(eq(loginAttempts.key, emailAttemptKey(email)));
}

// ---------- agent tokens ----------

export async function createApiToken(db: Db, userId: string, name: string, canWrite = false) {
  const token = `sw_${randomToken()}`;
  const tokenId = crypto.randomUUID();

  let tokenName = name.slice(0, 60);
  if (tokenName === "") {
    tokenName = "Agent";
  }

  await db.insert(apiTokens).values({
    id: tokenId,
    tokenHash: await sha256Hex(token),
    userId,
    name: tokenName,
    canWrite,
    createdAt: new Date(),
  });
  return { id: tokenId, token };
}
