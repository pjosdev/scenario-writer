import { describe, expect, it } from "vitest";

import { callApi, callMcp, createSignedInUser } from "./helpers";

const PNG_BASE64 = "iVBORw0KGgoBAgME";

async function setUpWriteToken(email: string) {
  const owner = await createSignedInUser(email);
  const projectResponse = await callApi("/api/projects", {
    sessionCookie: owner.sessionCookie,
    json: { name: "Protocol world" },
  });
  const project = (await projectResponse.json()) as { id: string; name: string };
  const tokenResponse = await callApi("/api/tokens", {
    sessionCookie: owner.sessionCookie,
    json: { name: "Claude", canWrite: true },
  });
  const { token } = (await tokenResponse.json()) as { token: string };
  return { sessionCookie: owner.sessionCookie, project, token };
}

async function callTool(token: string, name: string, toolArguments: Record<string, unknown>) {
  const reply = await callMcp(token, "tools/call", { name, arguments: toolArguments });
  return {
    text: reply.result?.content?.[0]?.text ?? "",
    isError: reply.result?.isError === true,
  };
}

describe("MCP protocol", () => {
  it("answers initialize with server info and write instructions", async () => {
    const { token } = await setUpWriteToken("mcp-init@example.com");
    const response = await callApi("/mcp", {
      bearerToken: token,
      json: {
        jsonrpc: "2.0",
        id: 7,
        method: "initialize",
        params: { protocolVersion: "2025-03-26" },
      },
    });
    const reply = (await response.json()) as {
      id: number;
      result: { protocolVersion: string; serverInfo: { name: string }; instructions: string };
    };
    expect(reply.id).toBe(7);
    expect(reply.result.protocolVersion).toBe("2025-03-26");
    expect(reply.result.serverInfo).toEqual({ name: "scenario-writer", version: "0.1.0" });
    expect(reply.result.instructions).toContain("Write access:");
  });

  it("answers ping, and gives notifications no body", async () => {
    const { token } = await setUpWriteToken("mcp-ping@example.com");
    const pingReply = await callMcp(token, "ping");
    expect(pingReply.result).toEqual({});

    const notificationResponse = await callApi("/mcp", {
      bearerToken: token,
      json: { jsonrpc: "2.0", method: "notifications/initialized" },
    });
    expect(notificationResponse.status).toBe(202);
  });

  it("returns JSON-RPC errors for unknown methods and tools", async () => {
    const { token } = await setUpWriteToken("mcp-unknown@example.com");
    const unknownMethod = await callMcp(token, "resources/list");
    expect(unknownMethod.error).toEqual({
      code: -32601,
      message: "Method not found: resources/list",
    });

    const unknownTool = await callMcp(token, "tools/call", { name: "nope", arguments: {} });
    expect(unknownTool.error).toEqual({ code: -32602, message: "Unknown tool: nope" });
  });

  it("rejects GET and unparseable bodies", async () => {
    const { token } = await setUpWriteToken("mcp-bad@example.com");
    const getResponse = await callApi("/mcp", { method: "GET", bearerToken: token });
    expect(getResponse.status).toBe(405);
    expect(getResponse.headers.get("Allow")).toBe("POST");

    const badResponse = await callApi("/mcp", {
      method: "POST",
      bearerToken: token,
      headers: { "Content-Type": "application/json" },
    });
    expect(badResponse.status).toBe(400);
    expect(await badResponse.json()).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    });
  });

  it("runs batches in order and leaves out notifications", async () => {
    const { project, token } = await setUpWriteToken("mcp-batch@example.com");
    const response = await callApi("/mcp", {
      bearerToken: token,
      json: [
        {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "create_entity",
            arguments: { project: project.id, type: "place", name: "Docks" },
          },
        },
        { jsonrpc: "2.0", method: "notifications/initialized" },
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "get_entity", arguments: { ref: "@docks", project: project.id } },
        },
      ],
    });
    const replies = (await response.json()) as {
      id: number;
      result: { content: { text: string }[] };
    }[];
    expect(replies.map((reply) => reply.id)).toEqual([1, 2]);
    expect(replies[1]?.result.content[0]?.text).toContain("Docks");

    const onlyNotifications = await callApi("/mcp", {
      bearerToken: token,
      json: [{ jsonrpc: "2.0", method: "notifications/initialized" }],
    });
    expect(onlyNotifications.status).toBe(202);
  });
});

describe("MCP read tools", () => {
  it("lists projects, indexes and searches", async () => {
    const { project, token } = await setUpWriteToken("mcp-read@example.com");
    await callTool(token, "create_entity", {
      project: project.id,
      type: "character",
      name: "Junichi",
      body: "Lives in a shoe box.",
    });

    const projects = await callTool(token, "list_projects", {});
    expect(projects.text).toContain("Protocol world");

    const index = await callTool(token, "get_index", { project: project.id, type: "character" });
    expect(index.text).toContain("Junichi");

    const hits = await callTool(token, "search", { query: "shoe box", project: project.id });
    expect(hits.text).toContain("Junichi");

    const noHits = await callTool(token, "search", { query: "zebra", project: project.id });
    expect(noHits).toEqual({ text: 'No matches for "zebra".', isError: false });
  });

  it("reports unknown projects and entities", async () => {
    const { token } = await setUpWriteToken("mcp-read-missing@example.com");
    const unknownProject = await callTool(token, "get_index", { project: "Atlantis" });
    expect(unknownProject).toEqual({
      text: 'No project matches "Atlantis". Use list_projects.',
      isError: true,
    });

    const unknownEntity = await callTool(token, "get_entity", { ref: "@ghost" });
    expect(unknownEntity).toEqual({
      text: 'No entity matches "@ghost". Use get_index or search.',
      isError: true,
    });
  });
});

describe("MCP write tools", () => {
  it("creates a project", async () => {
    const { token } = await setUpWriteToken("mcp-project@example.com");
    const result = await callTool(token, "create_project", { name: "New world" });
    expect(result.isError).toBe(false);
    expect(result.text).toMatch(
      /^Created project \*\*New world\*\* \(id `[0-9a-f-]+`\) with types character, event, place and one empty story\.$/,
    );
  });

  it("creates and updates a type, describing its starting fields", async () => {
    const { project, token } = await setUpWriteToken("mcp-type@example.com");
    const created = await callTool(token, "save_type", {
      project: project.id,
      label: "Faction",
      icon: "flag",
      color: "teal",
      fields: {
        leader: "link:character",
        members: "links:character",
        founded: "text",
        base: "link",
      },
    });
    expect(created).toEqual({
      text: "Created type **Faction** (key `faction`, plural Factions, flag, teal). Starting fields: leader (link:character), members (links:character), founded (text), base (link).",
      isError: false,
    });

    const updated = await callTool(token, "save_type", {
      project: project.id,
      type: "faction",
      plural: "Factions!",
    });
    expect(updated.text).toContain("Updated type **Faction**");

    const badFields = await callTool(token, "save_type", {
      project: project.id,
      label: "X",
      fields: { a: "number" },
    });
    expect(badFields).toEqual({
      text: 'Field "a": use "text", "link", "links", "link:<typeKey>" or "links:<typeKey>".',
      isError: true,
    });

    const notObject = await callTool(token, "save_type", {
      project: project.id,
      label: "X",
      fields: ["a"],
    });
    expect(notObject).toEqual({
      text: 'fields must be an object like { "leader": "link:character" }.',
      isError: true,
    });

    const missingProject = await callTool(token, "save_type", { label: "X" });
    expect(missingProject).toEqual({ text: "project is required.", isError: true });
  });

  it("refuses duplicate entities and unknown types", async () => {
    const { project, token } = await setUpWriteToken("mcp-dupe@example.com");
    await callTool(token, "create_entity", {
      project: project.id,
      type: "character",
      name: "Alex",
    });
    const duplicate = await callTool(token, "create_entity", {
      project: project.id,
      type: "character",
      name: "alex",
    });
    expect(duplicate).toEqual({
      text: "Alex (@alex) already exists in Protocol world. Use update_entity.",
      isError: true,
    });

    const unknownType = await callTool(token, "create_entity", {
      project: project.id,
      type: "planet",
      name: "Mars",
    });
    expect(unknownType).toEqual({
      text: 'No type "planet" in Protocol world. Use list_projects, or save_type to add one.',
      isError: true,
    });

    const noName = await callTool(token, "create_entity", {
      project: project.id,
      type: "character",
      name: "  ",
    });
    expect(noName).toEqual({ text: "name is required.", isError: true });
  });

  it("updates an entity: rename, fields, append to body, status", async () => {
    const { project, token } = await setUpWriteToken("mcp-update@example.com");
    await callTool(token, "create_entity", {
      project: project.id,
      type: "character",
      name: "Alex",
      body: "First paragraph.",
    });

    const nothing = await callTool(token, "update_entity", { ref: "@alex", project: project.id });
    expect(nothing).toEqual({
      text: "Nothing to change: pass name, fields, body, append_body or status.",
      isError: true,
    });

    const updated = await callTool(token, "update_entity", {
      ref: "@alex",
      project: project.id,
      name: "Alexandra",
      fields: { age: "40" },
      append_body: "Second paragraph.",
      status: "active",
    });
    expect(updated.isError).toBe(false);
    expect(updated.text).toContain("Alexandra");
    expect(updated.text).toContain("First paragraph.");
    expect(updated.text).toContain("Second paragraph.");
    expect(updated.text).toContain("40");

    const badRef = await callTool(token, "update_entity", {
      ref: "@alexandra",
      project: project.id,
      body: "Friend of [[@ghost]].",
    });
    expect(badRef).toEqual({
      text: "Nothing was saved.\nBody: nothing matches [[@ghost]].",
      isError: true,
    });
  });

  it("makes upload links", async () => {
    const { project, token } = await setUpWriteToken("mcp-upload-link@example.com");
    await callTool(token, "create_entity", {
      project: project.id,
      type: "character",
      name: "Alex",
    });
    const result = await callTool(token, "create_upload_link", {
      ref: "@alex",
      project: project.id,
      set_portrait: true,
    });
    expect(result.isError).toBe(false);
    expect(result.text).toMatch(
      /^Upload link for Alex's gallery, valid until .+ \(the last image uploaded becomes the portrait\):\n\ncurl -sS -F file=@"\/path\/to\/image\.png" https:\/\/writer\.test\/api\/upload\/\S+\n\nRepeat -F file=@\.\.\. for several files/,
    );
  });

  it("uploads a base64 image and makes it the portrait", async () => {
    const { project, token } = await setUpWriteToken("mcp-upload-image@example.com");
    await callTool(token, "create_entity", {
      project: project.id,
      type: "character",
      name: "Alex",
    });

    const first = await callTool(token, "upload_image", {
      ref: "@alex",
      project: project.id,
      data: PNG_BASE64,
      filename: "face",
    });
    expect(first.isError).toBe(false);
    expect(first.text).toMatch(
      /^Added face\.png \(image\/png, 12 B\) to Alex's gallery as the portrait\. Media id `[0-9a-f-]+`\.$/,
    );

    const second = await callTool(token, "upload_image", {
      ref: "@alex",
      project: project.id,
      data: `data:image/png;base64,${PNG_BASE64}`,
      set_portrait: true,
    });
    expect(second.text).toMatch(
      /^Added image\.png \(image\/png, 12 B\) to Alex's gallery as the portrait\./,
    );

    const notImage = await callTool(token, "upload_image", {
      ref: "@alex",
      project: project.id,
      data: "aGVsbG8=",
    });
    expect(notImage).toEqual({
      text: "That isn't an image. Only images can be uploaded here.",
      isError: true,
    });

    const noSource = await callTool(token, "upload_image", { ref: "@alex", project: project.id });
    expect(noSource).toEqual({ text: "Pass url or data.", isError: true });

    const badUrl = await callTool(token, "upload_image", {
      ref: "@alex",
      project: project.id,
      url: "ftp://x/y.png",
    });
    expect(badUrl).toEqual({ text: "url must be http(s).", isError: true });
  });

  it("deletes an entity", async () => {
    const { project, token } = await setUpWriteToken("mcp-delete@example.com");
    await callTool(token, "create_entity", {
      project: project.id,
      type: "character",
      name: "Alex",
    });
    const deleted = await callTool(token, "delete_entity", { ref: "@alex", project: project.id });
    expect(deleted).toEqual({ text: "Deleted Alex.", isError: false });

    const again = await callTool(token, "delete_entity", { ref: "@alex", project: project.id });
    expect(again).toEqual({ text: 'No entity matches "@alex".', isError: true });
  });
});
