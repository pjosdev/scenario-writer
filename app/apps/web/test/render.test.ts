import type { Field } from "@workspace/shared/model";
// The Renderer turns a database snapshot into the markdown agents read (agent API and MCP).
// Agents depend on this exact format, so most checks here are snapshots of the full output.
import { describe, expect, it } from "vitest";

import { Renderer, type Snapshot } from "../server/render";
import type { Entity, EntityTypeRow, Media, Project } from "../server/schema";

const MEDIA_BASE_URL = "https://writer.test/api/media";

const JUNICHI_ID = "11111111-1111-4111-8111-111111111111";
const ALEX_ID = "22222222-2222-4222-8222-222222222222";
const SECOND_ALEX_ID = "33333333-3333-4333-8333-333333333333";
const COLLEGE_ID = "44444444-4444-4444-8444-444444444444";
const STORY_ID = "55555555-5555-4555-8555-555555555555";
const OTHER_WORLD_ENTITY_ID = "66666666-6666-4666-8666-666666666666";
const DELETED_ID = "99999999-9999-4999-8999-999999999999";
const PORTRAIT_MEDIA_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PDF_MEDIA_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function dayInOctober(day: number) {
  return new Date(Date.UTC(2026, 9, day, 12, 0, 0));
}

const worldProject: Project = {
  id: "world",
  name: "World",
  createdAt: dayInOctober(1),
  updatedAt: dayInOctober(20),
};
const otherProject: Project = {
  id: "other",
  name: "Other",
  createdAt: dayInOctober(1),
  updatedAt: dayInOctober(2),
};

function typeRow(row: Omit<EntityTypeRow, "createdAt">): EntityTypeRow {
  return { ...row, createdAt: dayInOctober(1) };
}

const characterFields: Field[] = [
  { key: "age", kind: "text", value: "" },
  { key: "location", kind: "entity", value: "", refType: "place" },
];

const types: EntityTypeRow[] = [
  typeRow({
    projectId: "world",
    key: "character",
    label: "Character",
    plural: "Characters",
    icon: "user",
    color: "violet",
    fields: characterFields,
    sort: 0,
  }),
  typeRow({
    projectId: "world",
    key: "place",
    label: "Place",
    plural: "Places",
    icon: "map-pin",
    color: "green",
    fields: [],
    sort: 1,
  }),
  typeRow({
    projectId: "other",
    key: "character",
    label: "Character",
    plural: "Characters",
    icon: "user",
    color: "violet",
    fields: [],
    sort: 0,
  }),
];

function entity(row: Partial<Entity> & Pick<Entity, "id" | "type" | "name">): Entity {
  return {
    projectId: "world",
    fields: [],
    body: null,
    status: "active",
    coverId: null,
    createdAt: dayInOctober(5),
    updatedAt: dayInOctober(6),
    ...row,
  };
}

function text(value: string, marks?: { type: string; attrs?: Record<string, unknown> }[]) {
  if (marks) {
    return { type: "text", text: value, marks };
  }
  return { type: "text", text: value };
}

function paragraph(...content: unknown[]) {
  return { type: "paragraph", content };
}

const junichiBody = {
  type: "doc",
  content: [
    paragraph(
      { type: "entityMention", attrs: { id: ALEX_ID, label: "Alex" } },
      text(" is "),
      { type: "fieldRef", attrs: { id: ALEX_ID, key: "age", label: "Alex.age" } },
      text(" and "),
      text("very", [{ type: "bold" }]),
      text(" "),
      text("odd", [{ type: "italic" }, { type: "strike" }]),
      { type: "hardBreak" },
      text("site", [{ type: "link", attrs: { href: "https://example.com" } }]),
      text(" "),
      text("under", [{ type: "underline" }]),
    ),
    { type: "heading", attrs: { level: 1 }, content: [text("Early life")] },
    paragraph(
      { type: "fieldRef", attrs: { id: JUNICHI_ID, key: "name", label: "Junichi.name" } },
      text(" lives at "),
      { type: "fieldRef", attrs: { id: JUNICHI_ID, key: "location", label: "Junichi.location" } },
      text(", job: "),
      {
        type: "fieldRef",
        attrs: { id: JUNICHI_ID, key: "occupation", label: "Junichi.occupation" },
      },
      text(", gone: "),
      { type: "fieldRef", attrs: { id: DELETED_ID, key: "age", label: "Ghost.age" } },
    ),
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [paragraph(text("first")), paragraph(text("more of first"))] },
        { type: "listItem", content: [paragraph(text("second"))] },
      ],
    },
    {
      type: "orderedList",
      attrs: { start: 3 },
      content: [
        { type: "listItem", content: [paragraph(text("third"))] },
        { type: "listItem", content: [paragraph(text("fourth"))] },
      ],
    },
    { type: "blockquote", content: [paragraph(text("quoted")), paragraph(text("again"))] },
    { type: "horizontalRule" },
    { type: "image", attrs: { src: `/api/media/${PORTRAIT_MEDIA_ID}`, alt: "Junichi [young]" } },
    { type: "image", attrs: { src: "/api/media/not-a-real-id" } },
    paragraph(),
    paragraph(),
    paragraph(text("The end of the shoe box story.")),
  ],
};

const entities: Entity[] = [
  entity({
    id: JUNICHI_ID,
    type: "character",
    name: "Junichi",
    fields: [
      { key: "age", kind: "text", value: "52" },
      { key: "location", kind: "entity", value: COLLEGE_ID, refType: "place" },
      { key: "occupation", kind: "text", value: "" },
      { key: "enemies", kind: "entity", value: `${ALEX_ID},${DELETED_ID}`, multi: true },
    ],
    body: junichiBody,
    coverId: PORTRAIT_MEDIA_ID,
    createdAt: dayInOctober(3),
  }),
  entity({
    id: ALEX_ID,
    type: "character",
    name: "Alex",
    fields: [{ key: "age", kind: "text", value: "30" }],
    createdAt: dayInOctober(4),
  }),
  entity({
    id: SECOND_ALEX_ID,
    type: "character",
    name: "Alex",
    status: "draft",
    createdAt: dayInOctober(9),
  }),
  entity({ id: COLLEGE_ID, type: "place", name: "Clown College", createdAt: dayInOctober(2) }),
  entity({
    id: STORY_ID,
    type: "story",
    name: "Lesson 01",
    status: "draft",
    body: {
      type: "doc",
      content: [
        paragraph(
          { type: "entityMention", attrs: { id: JUNICHI_ID, label: "Junichi" } },
          text(" meets "),
          { type: "entityMention", attrs: { id: DELETED_ID, label: "Ghost" } },
          text(" in a shoe box."),
        ),
      ],
    },
  }),
  entity({
    id: OTHER_WORLD_ENTITY_ID,
    projectId: "other",
    type: "character",
    name: "Alexis",
  }),
];

const links: Snapshot["links"] = [
  { sourceId: JUNICHI_ID, targetId: ALEX_ID, relation: null },
  { sourceId: JUNICHI_ID, targetId: COLLEGE_ID, relation: "location" },
  { sourceId: JUNICHI_ID, targetId: ALEX_ID, relation: "enemies" },
  { sourceId: STORY_ID, targetId: JUNICHI_ID, relation: null },
];

function mediaRow(row: Omit<Media, "storedAs" | "createdAt">): Media {
  return { ...row, storedAs: `${row.id}.bin`, createdAt: dayInOctober(7) };
}

const media: Media[] = [
  mediaRow({
    id: PORTRAIT_MEDIA_ID,
    entityId: JUNICHI_ID,
    filename: "junichi.png",
    mime: "image/png",
    size: 2048,
  }),
  mediaRow({
    id: PDF_MEDIA_ID,
    entityId: JUNICHI_ID,
    filename: "notes.pdf",
    mime: "application/pdf",
    size: 3 * 1024 * 1024,
  }),
  mediaRow({
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    entityId: COLLEGE_ID,
    filename: "map.jpg",
    mime: "image/jpeg",
    size: 500,
  }),
];

function buildRenderer() {
  const snapshot: Snapshot = {
    projects: [worldProject, otherProject],
    types,
    entities,
    links,
    media,
  };
  return new Renderer(snapshot, MEDIA_BASE_URL);
}

function getEntity(renderer: Renderer, entityId: string) {
  const found = renderer.entityById.get(entityId);
  if (!found) {
    throw new Error(`No entity ${entityId} in the test snapshot`);
  }
  return found;
}

describe("Renderer.entity", () => {
  it("renders frontmatter, body, links and media", () => {
    const renderer = buildRenderer();
    const markdown = renderer.entityMarkdown(getEntity(renderer, JUNICHI_ID));

    expect(markdown).toContain('handle: "@junichi"');
    expect(markdown).toContain('file: "characters/junichi.md"');
    expect(markdown).toContain(`location: "[[clown-college|Clown College]]"`);
    expect(markdown).toContain("30<!--@alex.age-->");
    expect(markdown).toContain("## Links to");
    expect(markdown).toContain("## Linked from");
    expect(markdown).toMatchSnapshot();
  });

  it("shows deleted entities as (deleted) and leaves out empty sections", () => {
    const renderer = buildRenderer();
    const markdown = renderer.entityMarkdown(getEntity(renderer, STORY_ID));

    expect(markdown).toContain("Ghost (deleted)");
    expect(markdown).not.toContain("## Linked from");
    expect(markdown).not.toContain("## Media");
    expect(markdown).toMatchSnapshot();
  });

  it("renders an entity with no body", () => {
    const renderer = buildRenderer();
    expect(renderer.entityMarkdown(getEntity(renderer, COLLEGE_ID))).toMatchSnapshot();
  });
});

describe("Renderer.index and projectList", () => {
  it("lists every project's entities grouped by type", () => {
    expect(buildRenderer().indexMarkdown()).toMatchSnapshot();
  });

  it("narrows the index to one project and one type", () => {
    const index = buildRenderer().indexMarkdown({ projectId: "world", type: "character" });
    expect(index).not.toContain("### Places");
    expect(index).not.toContain("Project: Other");
    expect(index).toMatchSnapshot();
  });

  it("lists projects with counts", () => {
    expect(buildRenderer().projectList()).toMatchSnapshot();
  });

  it("says so when there are no projects", () => {
    const renderer = new Renderer(
      { projects: [], types: [], entities: [], links: [], media: [] },
      MEDIA_BASE_URL,
    );
    expect(renderer.projectList()).toBe("No projects yet.");
  });
});

describe("Renderer.resolve", () => {
  it("finds an entity by id", () => {
    expect(buildRenderer().resolve(COLLEGE_ID)?.name).toBe("Clown College");
  });

  it("finds an entity by @handle and by handle", () => {
    const renderer = buildRenderer();
    expect(renderer.resolve("@junichi")?.id).toBe(JUNICHI_ID);
    expect(renderer.resolve("junichi")?.id).toBe(JUNICHI_ID);
  });

  it("finds an entity by wikilink basename, with or without brackets, label and .md", () => {
    const renderer = buildRenderer();
    expect(renderer.resolve("clown-college")?.id).toBe(COLLEGE_ID);
    expect(renderer.resolve("[[clown-college|Clown College]]")?.id).toBe(COLLEGE_ID);
    expect(renderer.resolve("clown-college.md")?.id).toBe(COLLEGE_ID);
  });

  it("gives the older of two same-named entities the clean basename", () => {
    const renderer = buildRenderer();
    expect(renderer.basenameById.get(ALEX_ID)).toBe("alex");
    expect(renderer.basenameById.get(SECOND_ALEX_ID)).toBe("alex-333333");
    expect(renderer.resolve("alex-333333")?.id).toBe(SECOND_ALEX_ID);
  });

  it("strips accents and punctuation from basenames", () => {
    const renderer = new Renderer(
      {
        projects: [worldProject],
        types: [],
        entities: [
          entity({ id: "accented", type: "story", name: "Café Ñandú!" }),
          entity({ id: "symbols", type: "story", name: "!!!" }),
        ],
        links: [],
        media: [],
      },
      MEDIA_BASE_URL,
    );
    expect(renderer.basenameById.get("accented")).toBe("cafe-nandu");
    expect(renderer.basenameById.get("symbols")).toBe("untitled");
  });

  it("accepts a unique prefix, but not an ambiguous one", () => {
    const renderer = buildRenderer();
    expect(renderer.resolve("@clown")?.id).toBe(COLLEGE_ID);
    expect(renderer.resolve("@jun")?.id).toBe(JUNICHI_ID);
    // Both Alexes start with "ale" (and Alexis too, outside a project): no guess.
    expect(renderer.resolve("@ale", "world")).toBeUndefined();
    expect(renderer.resolve("@ale")).toBeUndefined();
  });

  it("only looks inside the given project", () => {
    const renderer = buildRenderer();
    expect(renderer.resolve("@alexis", "world")).toBeUndefined();
    expect(renderer.resolve("@alexis", "other")?.id).toBe(OTHER_WORLD_ENTITY_ID);
  });
});

describe("Renderer.search", () => {
  it("ranks name matches above field and body matches, with body snippets", () => {
    const renderer = buildRenderer();
    const results = renderer.search("Alex", 20, "world").map((result) => ({
      name: result.entity.name,
      score: result.score,
      snippet: result.snippet,
    }));
    expect(results).toMatchSnapshot();
  });

  it("finds text in the body and returns a snippet around it", () => {
    const results = buildRenderer().search("shoe box");
    expect(results.map((result) => result.entity.id)).toEqual([JUNICHI_ID, STORY_ID]);
    expect(results[0]?.snippet).toMatchSnapshot();
  });

  it("returns nothing for an empty query and respects the limit", () => {
    const renderer = buildRenderer();
    expect(renderer.search("   ")).toEqual([]);
    expect(renderer.search("a", 2)).toHaveLength(2);
  });
});

describe("Renderer summary helpers", () => {
  it("renders link field values as wikilinks", () => {
    const renderer = buildRenderer();
    const junichi = getEntity(renderer, JUNICHI_ID);
    const enemiesField = junichi.fields.find((field) => field.key === "enemies");
    if (!enemiesField) {
      throw new Error("Junichi should have an enemies field");
    }
    expect(renderer.fieldValue(enemiesField)).toBe("[[alex|Alex]], ? (deleted)");
  });

  it("renders one summary line per entity", () => {
    const renderer = buildRenderer();
    expect(renderer.summaryLine(getEntity(renderer, SECOND_ALEX_ID))).toBe(
      "- [[alex-333333|Alex]] `@alex`: draft · 0 links",
    );
  });

  it("names an entity's project", () => {
    const renderer = buildRenderer();
    expect(renderer.projectName(getEntity(renderer, OTHER_WORLD_ENTITY_ID))).toBe("Other");
  });
});
