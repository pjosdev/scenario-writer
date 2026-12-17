import { describe, expect, it } from "vitest";

import { callApi, createSignedInUser } from "./helpers";

type ProjectResponse = {
  id: string;
  name: string;
  role: string;
  counts: Record<string, number>;
  types: { key: string; label: string }[];
};

async function createProject(sessionCookie: string, name: string) {
  const response = await callApi("/api/projects", { sessionCookie, json: { name } });
  expect(response.status).toBe(201);
  return (await response.json()) as ProjectResponse;
}

describe("projects", () => {
  it("creates a project with the default types and one empty story", async () => {
    const owner = await createSignedInUser("project-owner@example.com");
    const project = await createProject(owner.sessionCookie, "SuperQuest6");

    expect(project.role).toBe("owner");
    expect(project.types.map((type) => type.key)).toEqual(["character", "event", "place"]);

    const entitiesResponse = await callApi(`/api/entities?project=${project.id}`, {
      sessionCookie: owner.sessionCookie,
    });
    const entities = (await entitiesResponse.json()) as { type: string; name: string }[];
    expect(entities).toEqual([expect.objectContaining({ type: "story", name: "Untitled story" })]);
  });

  it("lists your projects with entity counts", async () => {
    const owner = await createSignedInUser("project-lister@example.com");
    const project = await createProject(owner.sessionCookie, "Listed");

    const listResponse = await callApi("/api/projects", { sessionCookie: owner.sessionCookie });
    const projects = (await listResponse.json()) as ProjectResponse[];
    const listedProject = projects.find((candidate) => candidate.id === project.id);
    expect(listedProject?.counts).toEqual({ story: 1 });
  });

  it("hides a project from people who aren't members, until the owner adds them", async () => {
    const owner = await createSignedInUser("sharer@example.com");
    const outsider = await createSignedInUser("outsider@example.com");
    const project = await createProject(owner.sessionCookie, "Private");

    const hiddenResponse = await callApi(`/api/projects/${project.id}/types`, {
      sessionCookie: outsider.sessionCookie,
    });
    expect(hiddenResponse.status).toBe(404);

    const addResponse = await callApi(`/api/projects/${project.id}/members`, {
      sessionCookie: owner.sessionCookie,
      json: { email: "outsider@example.com" },
    });
    expect(addResponse.status).toBe(200);

    const visibleResponse = await callApi(`/api/projects/${project.id}/types`, {
      sessionCookie: outsider.sessionCookie,
    });
    expect(visibleResponse.status).toBe(200);
  });
});

describe("entity types", () => {
  it("adds a type and refuses a duplicate label", async () => {
    const owner = await createSignedInUser("type-maker@example.com");
    const project = await createProject(owner.sessionCookie, "Types");

    const createResponse = await callApi(`/api/projects/${project.id}/types`, {
      sessionCookie: owner.sessionCookie,
      json: { label: "Secret Society", icon: "flag", color: "teal" },
    });
    expect(createResponse.status).toBe(201);
    const createdType = (await createResponse.json()) as { key: string; plural: string };
    expect(createdType).toEqual(
      expect.objectContaining({ key: "secretsociety", plural: "Secret Societys" }),
    );

    const duplicateResponse = await callApi(`/api/projects/${project.id}/types`, {
      sessionCookie: owner.sessionCookie,
      json: { label: "secret society" },
    });
    expect(duplicateResponse.status).toBe(400);
  });

  it("won't delete a type that entities still use", async () => {
    const owner = await createSignedInUser("type-deleter@example.com");
    const project = await createProject(owner.sessionCookie, "Busy types");
    await callApi("/api/entities", {
      sessionCookie: owner.sessionCookie,
      json: { projectId: project.id, type: "place", name: "Clown College" },
    });

    const deleteResponse = await callApi(`/api/projects/${project.id}/types/place`, {
      method: "DELETE",
      sessionCookie: owner.sessionCookie,
    });
    expect(deleteResponse.status).toBe(409);
  });
});
