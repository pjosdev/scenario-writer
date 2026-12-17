import { describe, expect, it } from "vitest";

import { callApi, createSignedInUser } from "./helpers";

type ShortcutsResponse = { letters: Record<string, string> };

describe("shortcut letters", () => {
  it("starts with none chosen", async () => {
    const { sessionCookie } = await createSignedInUser("shortcuts-empty@example.com");
    const response = await callApi("/api/me/shortcuts", { sessionCookie });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ letters: {} });
  });

  it("saves them and gives them back", async () => {
    const { sessionCookie } = await createSignedInUser("shortcuts-save@example.com");
    const letters = { find: "K", "new:character": "C", "new:place": "L" };
    const saveResponse = await callApi("/api/me/shortcuts", {
      method: "PUT",
      sessionCookie,
      json: { letters },
    });
    expect(saveResponse.status).toBe(200);

    const readResponse = await callApi("/api/me/shortcuts", { sessionCookie });
    const saved = (await readResponse.json()) as ShortcutsResponse;
    expect(saved.letters).toEqual(letters);
  });

  it("drops bad actions, bad letters and a letter used twice", async () => {
    const { sessionCookie } = await createSignedInUser("shortcuts-clean@example.com");
    const response = await callApi("/api/me/shortcuts", {
      method: "PUT",
      sessionCookie,
      json: {
        letters: {
          find: "F",
          "new:event": "F",
          "new:place": "pp",
          "delete:everything": "D",
          "new:character": "c",
        },
      },
    });
    const saved = (await response.json()) as ShortcutsResponse;
    expect(saved.letters).toEqual({ find: "F" });
  });

  it("keeps each person's letters apart", async () => {
    const firstPerson = await createSignedInUser("shortcuts-first@example.com");
    const secondPerson = await createSignedInUser("shortcuts-second@example.com");
    await callApi("/api/me/shortcuts", {
      method: "PUT",
      sessionCookie: firstPerson.sessionCookie,
      json: { letters: { find: "Q" } },
    });

    const response = await callApi("/api/me/shortcuts", {
      sessionCookie: secondPerson.sessionCookie,
    });
    expect(await response.json()).toEqual({ letters: {} });
  });

  it("isn't reachable with an agent token", async () => {
    const { sessionCookie } = await createSignedInUser("shortcuts-agent@example.com");
    const tokenResponse = await callApi("/api/tokens", {
      sessionCookie,
      json: { name: "Agent", canWrite: true },
    });
    const { token } = (await tokenResponse.json()) as { token: string };

    const response = await callApi("/api/me/shortcuts", { bearerToken: token });
    expect(response.status).toBe(401);
  });
});
