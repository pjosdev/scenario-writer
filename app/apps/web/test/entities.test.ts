import { describe, expect, it } from "vitest";

import { callApi, createSignedInUser, paragraphWithMention } from "./helpers";

type LinkResponse = { id: string; name: string; type: string; relation: string | null };
type EntityResponse = {
  id: string;
  name: string;
  type: string;
  fields: { key: string; kind: string; value: string }[];
  body: { content: { content?: { type: string; attrs?: { id?: string; label?: string } }[] }[] };
  outgoing: LinkResponse[];
  incoming: LinkResponse[];
};

async function setUpProject(email: string) {
  const owner = await createSignedInUser(email);
  const projectResponse = await callApi("/api/projects", {
    sessionCookie: owner.sessionCookie,
    json: { name: "Linked world" },
  });
  const project = (await projectResponse.json()) as { id: string };
  return { sessionCookie: owner.sessionCookie, projectId: project.id };
}

async function createEntity(sessionCookie: string, input: Record<string, unknown>) {
  const response = await callApi("/api/entities", { sessionCookie, json: input });
  expect(response.status).toBe(201);
  return (await response.json()) as EntityResponse;
}

async function getEntity(sessionCookie: string, entityId: string) {
  const response = await callApi(`/api/entities/${entityId}`, { sessionCookie });
  expect(response.status).toBe(200);
  return (await response.json()) as EntityResponse;
}

describe("entities and links", () => {
  it("gives a new entity its type's starting fields", async () => {
    const { sessionCookie, projectId } = await setUpProject("starting-fields@example.com");
    const character = await createEntity(sessionCookie, {
      projectId,
      type: "character",
      name: "Junichi",
    });
    expect(character.fields.map((field) => field.key)).toEqual(["age", "occupation", "location"]);
  });

  it("turns a chip in the body into a link both ways", async () => {
    const { sessionCookie, projectId } = await setUpProject("chips@example.com");
    const alex = await createEntity(sessionCookie, { projectId, type: "character", name: "Alex" });
    const story = await createEntity(sessionCookie, {
      projectId,
      type: "story",
      name: "Lesson 01",
      body: { type: "doc", content: [paragraphWithMention(alex)] },
    });

    expect(story.outgoing).toEqual([
      { id: alex.id, name: "Alex", type: "character", relation: null },
    ]);

    const alexWithLinks = await getEntity(sessionCookie, alex.id);
    expect(alexWithLinks.incoming).toEqual([
      { id: story.id, name: "Lesson 01", type: "story", relation: null },
    ]);
  });

  it("turns a link field into a link with the field key as the relation", async () => {
    const { sessionCookie, projectId } = await setUpProject("link-fields@example.com");
    const college = await createEntity(sessionCookie, {
      projectId,
      type: "place",
      name: "Clown College",
    });
    const junichi = await createEntity(sessionCookie, {
      projectId,
      type: "character",
      name: "Junichi",
      fields: [{ key: "location", kind: "entity", value: college.id, refType: "place" }],
    });

    expect(junichi.outgoing).toEqual([
      { id: college.id, name: "Clown College", type: "place", relation: "location" },
    ]);
  });

  it("never links across projects", async () => {
    const { sessionCookie, projectId } = await setUpProject("cross-project@example.com");
    const otherProjectResponse = await callApi("/api/projects", {
      sessionCookie,
      json: { name: "Other world" },
    });
    const otherProject = (await otherProjectResponse.json()) as { id: string };
    const stranger = await createEntity(sessionCookie, {
      projectId: otherProject.id,
      type: "character",
      name: "Stranger",
    });

    const story = await createEntity(sessionCookie, {
      projectId,
      type: "story",
      name: "Lonely",
      body: { type: "doc", content: [paragraphWithMention(stranger)] },
    });
    expect(story.outgoing).toEqual([]);
  });

  it("rebuilds links when the body changes", async () => {
    const { sessionCookie, projectId } = await setUpProject("relink@example.com");
    const alex = await createEntity(sessionCookie, { projectId, type: "character", name: "Alex" });
    const story = await createEntity(sessionCookie, {
      projectId,
      type: "story",
      name: "Draft",
      body: { type: "doc", content: [paragraphWithMention(alex)] },
    });

    const patchResponse = await callApi(`/api/entities/${story.id}`, {
      method: "PATCH",
      sessionCookie,
      json: { body: { type: "doc", content: [{ type: "paragraph" }] } },
    });
    const patchedStory = (await patchResponse.json()) as EntityResponse;
    expect(patchedStory.outgoing).toEqual([]);
  });

  it("replaces an entity: chips that pointed at it now point at the new one", async () => {
    const { sessionCookie, projectId } = await setUpProject("replace@example.com");
    const alex = await createEntity(sessionCookie, { projectId, type: "character", name: "Alex" });
    const story = await createEntity(sessionCookie, {
      projectId,
      type: "story",
      name: "Lesson 02",
      body: { type: "doc", content: [paragraphWithMention(alex)] },
    });

    const replaceResponse = await callApi(`/api/entities/${alex.id}/replace`, {
      sessionCookie,
      json: { name: "Alexandra", type: "character" },
    });
    expect(replaceResponse.status).toBe(201);
    const replacement = (await replaceResponse.json()) as {
      entity: EntityResponse;
      updated: string[];
    };
    expect(replacement.updated).toEqual([story.id]);

    const updatedStory = await getEntity(sessionCookie, story.id);
    const chip = updatedStory.body.content[0]?.content?.[0];
    expect(chip?.attrs).toEqual(
      expect.objectContaining({ id: replacement.entity.id, label: "Alexandra" }),
    );
    expect(updatedStory.outgoing.map((link) => link.name)).toEqual(["Alexandra"]);

    const oldEntityResponse = await callApi(`/api/entities/${alex.id}`, { sessionCookie });
    expect(oldEntityResponse.status).toBe(404);
  });

  it("deletes an entity but leaves chips to it in the text", async () => {
    const { sessionCookie, projectId } = await setUpProject("delete@example.com");
    const alex = await createEntity(sessionCookie, { projectId, type: "character", name: "Alex" });
    const story = await createEntity(sessionCookie, {
      projectId,
      type: "story",
      name: "Lesson 03",
      body: { type: "doc", content: [paragraphWithMention(alex)] },
    });

    const deleteResponse = await callApi(`/api/entities/${alex.id}`, {
      method: "DELETE",
      sessionCookie,
    });
    expect(deleteResponse.status).toBe(200);

    const storyAfterDelete = await getEntity(sessionCookie, story.id);
    expect(storyAfterDelete.outgoing).toEqual([]);
    expect(storyAfterDelete.body.content[0]?.content?.[0]?.attrs?.id).toBe(alex.id);
  });
});
