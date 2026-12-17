// Sign in, sign out, and who am I.
//
// The web app signs in with POST /api/auth/login and gets its session in an HttpOnly cookie.
// The desktop app signs in with POST /api/auth/token and gets the same kind of session as a token,
// which it sends back as `Authorization: Bearer <token>` (cookies don't work from Electron).
import { eq } from "drizzle-orm";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

import {
  clearFailures,
  createSession,
  deleteSession,
  isLockedOut,
  normalizeEmail,
  readBearerToken,
  recordFailure,
  SESSION_COOKIE,
  SESSION_DAYS,
  verifyPassword,
} from "../auth";
import { getDb, type Db } from "../db";
import type { ApiApp, ApiContext } from "../hono-types";
import { readJsonBodyOrEmpty } from "../http-helpers";
import { hashPassword } from "../password";
import { users, type User } from "../schema";

const SECONDS_PER_DAY = 86400;

// Checked when the account doesn't exist, so timing doesn't reveal whether it does.
const DUMMY_PASSWORD_HASH =
  "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

function setSessionCookie(context: ApiContext, token: string) {
  setCookie(context, SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    maxAge: SESSION_DAYS * SECONDS_PER_DAY,
  });
}

type SignInResult = { user: User; errorResponse?: undefined } | { errorResponse: Response };

/**
 * Check the email and password in the request body, with lockout after too many failures.
 * Shared by the cookie sign-in (web) and the token sign-in (desktop).
 */
async function checkSignIn(context: ApiContext, db: Db): Promise<SignInResult> {
  const requestBody = (await readJsonBodyOrEmpty(context)) as {
    email?: unknown;
    password?: unknown;
  };

  let email = "";
  if (typeof requestBody.email === "string") {
    email = normalizeEmail(requestBody.email);
  }
  const ipAddress = context.req.header("cf-connecting-ip") ?? "local";
  if (await isLockedOut(db, ipAddress, email)) {
    const lockedOutResponse = context.json(
      { error: "Too many attempts. Try again in 15 minutes." },
      429,
    );
    return { errorResponse: lockedOutResponse };
  }

  let user: User | undefined = undefined;
  if (email) {
    user = await db.select().from(users).where(eq(users.email, email)).get();
  }

  // Always run a hash so timing doesn't reveal whether the account exists.
  const storedHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
  let isPasswordCorrect = false;
  if (typeof requestBody.password === "string") {
    const hashMatches = await verifyPassword(requestBody.password, storedHash);
    const accountHasPassword = Boolean(user?.passwordHash);
    isPasswordCorrect = hashMatches && accountHasPassword;
  }

  if (!isPasswordCorrect || !user) {
    await recordFailure(db, ipAddress, email);
    const wrongPasswordResponse = context.json({ error: "Wrong email or password." }, 401);
    return { errorResponse: wrongPasswordResponse };
  }

  await clearFailures(db, email);
  return { user };
}

function publicUser(user: User) {
  return { id: user.id, email: user.email, name: user.name };
}

function isRegistrationEmail(email: string) {
  if (email.length > 254) return false;
  const [local, domain, extra] = email.split("@");
  if (!local || !domain || extra !== undefined || local.length > 64) return false;
  if (!/^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/.test(local))
    return false;
  const labels = domain.split(".");
  return (
    labels.length > 1 &&
    labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  );
}

export function registerAuthRoutes(app: ApiApp) {
  // Require email at registration only so existing usernames can still sign in.
  app.post("/api/auth/register", async (context) => {
    const input = await context.req.json().catch(() => null);
    const email = typeof input?.email === "string" ? normalizeEmail(input.email) : "";
    if (!isRegistrationEmail(email)) {
      return context.json({ error: "Enter a valid email address." }, 400);
    }
    if (
      typeof input?.password !== "string" ||
      input.password.length < 12 ||
      input.password.length > 256
    ) {
      return context.json({ error: "Choose a password with 12–256 characters." }, 400);
    }
    const passwordHash = await hashPassword(input.password);
    const result = await getDb(context.env)
      .insert(users)
      .values({ id: crypto.randomUUID(), email, passwordHash, createdAt: new Date() })
      .onConflictDoNothing()
      .returning({ id: users.id });
    if (!result.length)
      return context.json({ error: "That email address is already registered." }, 409);
    return context.json({ ok: true }, 201);
  });

  app.post("/api/auth/login", async (context) => {
    const db = getDb(context.env);
    const signIn = await checkSignIn(context, db);
    if (signIn.errorResponse) {
      return signIn.errorResponse;
    }

    await deleteSession(db, getCookie(context, SESSION_COOKIE));
    const sessionToken = await createSession(db, signIn.user.id);
    setSessionCookie(context, sessionToken);
    return context.json(publicUser(signIn.user));
  });

  // The desktop app's sign-in: the session token is in the response body, never in a cookie.
  app.post("/api/auth/token", async (context) => {
    const db = getDb(context.env);
    const signIn = await checkSignIn(context, db);
    if (signIn.errorResponse) {
      return signIn.errorResponse;
    }

    const sessionToken = await createSession(db, signIn.user.id);
    return context.json({ token: sessionToken, user: publicUser(signIn.user) });
  });

  // Ends the session from the cookie (web) and/or the bearer token (desktop). An agent token
  // sent here isn't a session, so nothing happens to it.
  app.post("/api/auth/logout", async (context) => {
    const db = getDb(context.env);
    await deleteSession(db, getCookie(context, SESSION_COOKIE));
    await deleteSession(db, readBearerToken(context.req.header("Authorization")));
    deleteCookie(context, SESSION_COOKIE, { path: "/", secure: true });
    return context.json({ ok: true });
  });

  app.get("/api/auth/me", (context) => context.json(context.get("identity").user));
}
