import { describe, expect, it } from "vitest";

import { callApi, createSignedInUser, createUser } from "./helpers";

type TokenSignInResponse = { token: string; user: { email: string } };

async function signInForToken(email: string, password: string) {
  const response = await callApi("/api/auth/token", { json: { email, password } });
  expect(response.status).toBe(200);
  return (await response.json()) as TokenSignInResponse;
}

describe("desktop sign-in (session as a bearer token)", () => {
  it("returns a session token in the body and sets no cookie", async () => {
    await createUser("desktop@example.com", "the right password");
    const response = await callApi("/api/auth/token", {
      json: { email: "desktop@example.com", password: "the right password" },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Set-Cookie")).toBeNull();

    const signIn = (await response.json()) as TokenSignInResponse;
    expect(signIn.user.email).toBe("desktop@example.com");
    expect(signIn.token.length).toBeGreaterThan(20);
  });

  it("rejects a wrong password", async () => {
    await createUser("desktop-wrong@example.com", "the right password");
    const response = await callApi("/api/auth/token", {
      json: { email: "desktop-wrong@example.com", password: "nope" },
    });
    expect(response.status).toBe(401);
  });

  it("gives the token full access, like a signed-in person (not an agent)", async () => {
    await createUser("desktop-full@example.com", "the right password");
    const { token } = await signInForToken("desktop-full@example.com", "the right password");

    const meResponse = await callApi("/api/auth/me", { bearerToken: token });
    expect(meResponse.status).toBe(200);

    // Agent tokens may never manage tokens; a person's desktop session may.
    const tokensResponse = await callApi("/api/tokens", { bearerToken: token });
    expect(tokensResponse.status).toBe(200);

    const createProjectResponse = await callApi("/api/projects", {
      bearerToken: token,
      json: { name: "From the desktop" },
    });
    expect(createProjectResponse.status).toBe(201);
  });

  it("signs out: the token stops working", async () => {
    await createUser("desktop-out@example.com", "the right password");
    const { token } = await signInForToken("desktop-out@example.com", "the right password");

    const logoutResponse = await callApi("/api/auth/logout", {
      method: "POST",
      bearerToken: token,
    });
    expect(logoutResponse.status).toBe(200);

    const meResponse = await callApi("/api/auth/me", { bearerToken: token });
    expect(meResponse.status).toBe(401);
  });

  it("shares the lockout with the web sign-in", async () => {
    await createUser("desktop-locked@example.com", "the right password");
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await callApi("/api/auth/login", {
        json: { email: "desktop-locked@example.com", password: "wrong" },
      });
    }

    const response = await callApi("/api/auth/token", {
      json: { email: "desktop-locked@example.com", password: "the right password" },
    });
    expect(response.status).toBe(429);
  });

  it("leaves an agent token alone when it's sent to sign out", async () => {
    const owner = await createSignedInUser("agent-logout@example.com");
    const tokenResponse = await callApi("/api/tokens", {
      sessionCookie: owner.sessionCookie,
      json: { name: "Claude", canWrite: false },
    });
    const { token: agentToken } = (await tokenResponse.json()) as { token: string };

    await callApi("/api/auth/logout", { method: "POST", bearerToken: agentToken });

    const agentResponse = await callApi("/api/agent/projects", { bearerToken: agentToken });
    expect(agentResponse.status).toBe(200);
  });
});
