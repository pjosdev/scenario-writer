import { describe, expect, it } from "vitest";

import { callApi, callMcp, createSignedInUser } from "./helpers";

async function setUpProjectWithToken(email: string, canWrite: boolean) {
  const owner = await createSignedInUser(email);
  const projectResponse = await callApi("/api/projects", {
    sessionCookie: owner.sessionCookie,
    json: { name: "Agent world" },
  });
  const project = (await projectResponse.json()) as { id: string; name: string };

  const tokenResponse = await callApi("/api/tokens", {
    sessionCookie: owner.sessionCookie,
    json: { name: "Claude", canWrite },
  });
  expect(tokenResponse.status).toBe(201);
  const { token } = (await tokenResponse.json()) as { token: string };
  expect(token.startsWith("sw_")).toBe(true);

  return { sessionCookie: owner.sessionCookie, project, token };
}

describe("agent tokens", () => {
  it("lets a read-only token read the agent API but not write", async () => {
    const { project, token } = await setUpProjectWithToken("reader@example.com", false);

    const indexResponse = await callApi(`/api/agent/index.md?project=${project.id}`, {
      bearerToken: token,
    });
    expect(indexResponse.status).toBe(200);
    expect(indexResponse.headers.get("Content-Type")).toContain("text/markdown");
    expect(await indexResponse.text()).toContain("Untitled story");

    const writeResponse = await callApi("/api/entities", {
      bearerToken: token,
      json: { projectId: project.id, type: "character", name: "Sneaky" },
    });
    expect(writeResponse.status).toBe(401);
  });

  it("never lets an agent token manage tokens", async () => {
    const { token } = await setUpProjectWithToken("token-manager@example.com", true);
    const response = await callApi("/api/tokens", { bearerToken: token });
    expect(response.status).toBe(401);
  });
});

describe("MCP", () => {
  it("offers only read tools to a read-only token", async () => {
    const { token } = await setUpProjectWithToken("mcp-reader@example.com", false);
    const reply = await callMcp(token, "tools/list");
    const toolNames = reply.result?.tools?.map((tool) => tool.name);
    expect(toolNames).toEqual(["list_projects", "get_index", "get_entity", "search"]);
  });

  it("offers write tools to a write token", async () => {
    const { token } = await setUpProjectWithToken("mcp-writer@example.com", true);
    const reply = await callMcp(token, "tools/list");
    const toolNames = reply.result?.tools?.map((tool) => tool.name);
    expect(toolNames).toContain("create_entity");
    expect(toolNames).toContain("update_entity");
  });

  it("creates entities from markdown, with [[links]] turned into real links", async () => {
    const { sessionCookie, project, token } = await setUpProjectWithToken(
      "mcp-creator@example.com",
      true,
    );

    const alexReply = await callMcp(token, "tools/call", {
      name: "create_entity",
      arguments: { project: project.id, type: "character", name: "Alex", fields: { age: "52" } },
    });
    expect(alexReply.result?.isError).toBeUndefined();

    const maraReply = await callMcp(token, "tools/call", {
      name: "create_entity",
      arguments: {
        project: project.id,
        type: "character",
        name: "Mara",
        body: "Best friend of [[@alex]], who is {{@alex.age}}.",
      },
    });
    expect(maraReply.result?.isError).toBeUndefined();
    expect(maraReply.result?.content?.[0]?.text).toContain("Mara");

    const entitiesResponse = await callApi(`/api/entities?project=${project.id}&type=character`, {
      sessionCookie,
    });
    const characters = (await entitiesResponse.json()) as { id: string; name: string }[];
    const mara = characters.find((character) => character.name === "Mara");
    const maraResponse = await callApi(`/api/entities/${mara?.id}`, { sessionCookie });
    const maraWithLinks = (await maraResponse.json()) as { outgoing: { name: string }[] };
    // The chip and the field reference both point at Alex with no relation: one link, not two.
    expect(maraWithLinks.outgoing.map((link) => link.name)).toEqual(["Alex"]);
  });

  it("refuses to save anything when a link points at nothing", async () => {
    const { project, token } = await setUpProjectWithToken("mcp-missing@example.com", true);
    const reply = await callMcp(token, "tools/call", {
      name: "create_entity",
      arguments: {
        project: project.id,
        type: "character",
        name: "Lonely",
        body: "Friend of [[@nobody]].",
      },
    });
    expect(reply.result?.isError).toBe(true);
    expect(reply.result?.content?.[0]?.text).toContain("Nothing was saved");
  });

  it("tells a read-only token it can't write", async () => {
    const { project, token } = await setUpProjectWithToken("mcp-denied@example.com", false);
    const reply = await callMcp(token, "tools/call", {
      name: "create_entity",
      arguments: { project: project.id, type: "character", name: "Nope" },
    });
    expect(reply.result?.isError).toBe(true);
  });

  it("returns an entity as markdown", async () => {
    const { project, token } = await setUpProjectWithToken("mcp-get@example.com", true);
    await callMcp(token, "tools/call", {
      name: "create_entity",
      arguments: {
        project: project.id,
        type: "place",
        name: "Clown College",
        body: "A **serious** school.",
      },
    });

    const reply = await callMcp(token, "tools/call", {
      name: "get_entity",
      arguments: { ref: "@clowncollege", project: project.id },
    });
    const markdown = reply.result?.content?.[0]?.text ?? "";
    expect(markdown).toContain("Clown College");
    expect(markdown).toContain("**serious**");
  });
});
