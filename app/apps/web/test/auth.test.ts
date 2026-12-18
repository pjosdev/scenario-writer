import { describe, expect, it } from "vitest";

import { callApi, createSignedInUser, createUser, signIn } from "./helpers";

describe("sign-in", () => {
  it("rejects a wrong password", async () => {
    await createUser("wrong-password@example.com", "the right password");
    const response = await callApi("/api/auth/login", {
      json: { email: "wrong-password@example.com", password: "not it" },
    });
    expect(response.status).toBe(401);
  });

  it("signs in with an HttpOnly session cookie and returns who you are", async () => {
    await createUser("person@example.com", "the right password");
    const loginResponse = await callApi("/api/auth/login", {
      json: { email: "  Person@Example.com ", password: "the right password" },
    });
    expect(loginResponse.status).toBe(200);
    expect(loginResponse.headers.get("Set-Cookie")).toContain("HttpOnly");

    const sessionCookie = await signIn("person@example.com", "the right password");
    const meResponse = await callApi("/api/auth/me", { sessionCookie });
    expect(meResponse.status).toBe(200);
    const me = (await meResponse.json()) as { email: string };
    expect(me.email).toBe("person@example.com");
  });

  it("refuses API requests without a session", async () => {
    const response = await callApi("/api/projects");
    expect(response.status).toBe(401);
  });

  it("signs out: the old cookie stops working", async () => {
    const user = await createSignedInUser("sign-out@example.com");
    const logoutResponse = await callApi("/api/auth/logout", {
      method: "POST",
      sessionCookie: user.sessionCookie,
    });
    expect(logoutResponse.status).toBe(200);

    const meResponse = await callApi("/api/auth/me", { sessionCookie: user.sessionCookie });
    expect(meResponse.status).toBe(401);
  });

  it("locks an email out after 5 wrong passwords, even for the right one", async () => {
    await createUser("lockout@example.com", "the right password");
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await callApi("/api/auth/login", {
        json: { email: "lockout@example.com", password: "wrong" },
      });
      expect(response.status).toBe(401);
    }

    const lockedResponse = await callApi("/api/auth/login", {
      json: { email: "lockout@example.com", password: "the right password" },
    });
    expect(lockedResponse.status).toBe(429);
  });
});

it("has no sign-up: the register route is closed and no account is created", async () => {
  const strangerCredentials = { email: "stranger@example.com", password: "a long test password" };

  const registerResponse = await callApi("/api/auth/register", { json: strangerCredentials });
  expect(registerResponse.status).toBe(401);

  const loginResponse = await callApi("/api/auth/login", { json: strangerCredentials });
  expect(loginResponse.status).toBe(401);
});
