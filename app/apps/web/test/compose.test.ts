import type { Field } from "@workspace/shared/model";
import { describe, expect, it } from "vitest";

import { applyFields, parseBody, type ResolveRef, type LinkTarget } from "../server/compose";

const ALEX: LinkTarget = {
  id: "alex-id",
  name: "Alex",
  type: "character",
  fields: [{ key: "age", kind: "text", value: "52" }],
};
const MARA: LinkTarget = { id: "mara-id", name: "Mara", type: "character", fields: [] };
const CLOWN_COLLEGE: LinkTarget = {
  id: "college-id",
  name: "Clown College",
  type: "place",
  fields: [],
};

const TARGETS_BY_HANDLE: Record<string, LinkTarget> = {
  alex: ALEX,
  mara: MARA,
  clowncollege: CLOWN_COLLEGE,
};

/** Resolves "alex", "@alex" or "Alex" the way a handle lookup would. Anything else is missing. */
const resolveByHandle: ResolveRef = (ref) => {
  const handle = ref
    .replace(/^@/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
  return TARGETS_BY_HANDLE[handle];
};

function text(value: string) {
  return { type: "text", text: value };
}

describe("parseBody", () => {
  it("gives an empty body one empty paragraph", () => {
    expect(parseBody("", resolveByHandle)).toEqual({
      doc: { type: "doc", content: [{ type: "paragraph" }] },
      missing: [],
    });
  });

  it("splits paragraphs on blank lines and turns single newlines into line breaks", () => {
    const { doc } = parseBody("First line\n  second line  \n\nNew paragraph", resolveByHandle);
    expect(doc.content).toEqual([
      {
        type: "paragraph",
        content: [text("First line"), { type: "hardBreak" }, text("second line")],
      },
      { type: "paragraph", content: [text("New paragraph")] },
    ]);
  });

  it("normalises Windows line endings", () => {
    const { doc } = parseBody("One\r\n\r\nTwo", resolveByHandle);
    expect(doc.content).toEqual([
      { type: "paragraph", content: [text("One")] },
      { type: "paragraph", content: [text("Two")] },
    ]);
  });

  it("makes # and ## the top heading level, ### the next", () => {
    const { doc } = parseBody("# Title\n## Also top\n### Second\n#### Third", resolveByHandle);
    expect(doc.content).toEqual([
      { type: "heading", attrs: { level: 1 }, content: [text("Title")] },
      { type: "heading", attrs: { level: 1 }, content: [text("Also top")] },
      { type: "heading", attrs: { level: 2 }, content: [text("Second")] },
      { type: "heading", attrs: { level: 3 }, content: [text("Third")] },
    ]);
  });

  it("turns --- and *** into rules", () => {
    const { doc } = parseBody("---\n***", resolveByHandle);
    expect(doc.content).toEqual([{ type: "horizontalRule" }, { type: "horizontalRule" }]);
  });

  it("builds bullet and ordered lists, splitting when the kind changes", () => {
    const { doc } = parseBody("- one\n* two\n1. first\n2. second", resolveByHandle);
    expect(doc.content).toEqual([
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [{ type: "paragraph", content: [text("one")] }] },
          { type: "listItem", content: [{ type: "paragraph", content: [text("two")] }] },
        ],
      },
      {
        type: "orderedList",
        attrs: { start: 1 },
        content: [
          { type: "listItem", content: [{ type: "paragraph", content: [text("first")] }] },
          { type: "listItem", content: [{ type: "paragraph", content: [text("second")] }] },
        ],
      },
    ]);
  });

  it("gives an empty list item an empty paragraph", () => {
    const { doc } = parseBody("- **", resolveByHandle);
    expect(doc.content).toEqual([
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [{ type: "paragraph", content: [text("**")] }] }],
      },
    ]);
  });

  it("wraps > lines in a blockquote with their own blocks inside", () => {
    const { doc } = parseBody("> quoted\n> more\n>\n> # inner", resolveByHandle);
    expect(doc.content).toEqual([
      {
        type: "blockquote",
        content: [
          { type: "paragraph", content: [text("quoted"), { type: "hardBreak" }, text("more")] },
          { type: "heading", attrs: { level: 1 }, content: [text("inner")] },
        ],
      },
    ]);
  });

  it("ends a paragraph where a heading, list, quote or rule starts", () => {
    const { doc } = parseBody("Intro\n- item\nAfter\n> quote", resolveByHandle);
    expect(doc.content.map((block) => block.type)).toEqual([
      "paragraph",
      "bulletList",
      "paragraph",
      "blockquote",
    ]);
  });

  it("marks **bold** and *italic*", () => {
    const { doc } = parseBody("A **bold** and *italic* word", resolveByHandle);
    expect(doc.content).toEqual([
      {
        type: "paragraph",
        content: [
          text("A "),
          { type: "text", text: "bold", marks: [{ type: "bold" }] },
          text(" and "),
          { type: "text", text: "italic", marks: [{ type: "italic" }] },
          text(" word"),
        ],
      },
    ]);
  });

  it("turns [[ref]] and [[ref|label]] into chips labelled with the entity's name", () => {
    const { doc, missing } = parseBody("[[alex]] met [[@mara|Someone]].", resolveByHandle);
    expect(missing).toEqual([]);
    expect(doc.content).toEqual([
      {
        type: "paragraph",
        content: [
          {
            type: "entityMention",
            attrs: { id: "alex-id", type: "character", label: "Alex", relation: null },
          },
          text(" met "),
          {
            type: "entityMention",
            attrs: { id: "mara-id", type: "character", label: "Mara", relation: null },
          },
          text("."),
        ],
      },
    ]);
  });

  it("turns {{@handle.field}} into a live field reference, including .name", () => {
    const { doc, missing } = parseBody("Age {{@alex.age}}, name {{alex.name}}", resolveByHandle);
    expect(missing).toEqual([]);
    expect(doc.content).toEqual([
      {
        type: "paragraph",
        content: [
          text("Age "),
          {
            type: "fieldRef",
            attrs: { id: "alex-id", key: "age", type: "character", label: "Alex.age" },
          },
          text(", name "),
          {
            type: "fieldRef",
            attrs: { id: "alex-id", key: "name", type: "character", label: "Alex.name" },
          },
        ],
      },
    ]);
  });

  it("collects refs that don't resolve instead of writing broken chips", () => {
    const { doc, missing } = parseBody(
      "[[nobody]] {{@nobody.age}} {{@alex.height}} [[nobody]]",
      resolveByHandle,
    );
    expect(missing).toEqual([
      "[[nobody]]",
      "{{@nobody.age}}",
      '{{@alex.height}} (Alex has no "height" field)',
    ]);
    expect(doc.content).toEqual([
      { type: "paragraph", content: [text(" "), text(" "), text(" ")] },
    ]);
  });
});

describe("applyFields", () => {
  const characterTemplate: Field[] = [
    { key: "age", kind: "text", value: "" },
    { key: "location", kind: "entity", value: "", refType: "place" },
  ];

  it("sets text fields from strings, numbers and booleans", () => {
    const { fields, errors } = applyFields(
      characterTemplate,
      { age: "52", height: 180, retired: true },
      resolveByHandle,
    );
    expect(errors).toEqual([]);
    expect(fields).toEqual([
      { key: "age", kind: "text", value: "52" },
      { key: "location", kind: "entity", value: "", refType: "place" },
      { key: "height", kind: "text", value: "180" },
      { key: "retired", kind: "text", value: "true" },
    ]);
  });

  it("doesn't change the fields it was given", () => {
    const existing: Field[] = [{ key: "age", kind: "text", value: "1" }];
    applyFields(existing, { age: "2" }, resolveByHandle);
    expect(existing).toEqual([{ key: "age", kind: "text", value: "1" }]);
  });

  it("makes a new field a single link from @handle or [[ref]]", () => {
    const { fields, errors } = applyFields(
      [],
      { friend: "@alex", rival: "[[mara|Mara]]" },
      resolveByHandle,
    );
    expect(errors).toEqual([]);
    expect(fields).toEqual([
      { key: "friend", kind: "entity", value: "alex-id", refType: "character" },
      { key: "rival", kind: "entity", value: "mara-id", refType: "character" },
    ]);
  });

  it("makes a list of refs a multi-link", () => {
    const { fields } = applyFields([], { friends: ["@alex", "@mara", "@alex"] }, resolveByHandle);
    expect(fields).toEqual([
      {
        key: "friends",
        kind: "entity",
        value: "alex-id,mara-id",
        multi: true,
        refType: "character",
      },
    ]);
  });

  it("takes comma-separated refs for an existing link field, keeping its refType", () => {
    const { fields } = applyFields(
      characterTemplate,
      { location: "@clowncollege, @alex" },
      resolveByHandle,
    );
    expect(fields[1]).toEqual({
      key: "location",
      kind: "entity",
      value: "college-id",
      refType: "place",
    });
  });

  it("forces plain text with { text }", () => {
    const { fields } = applyFields([], { motto: { text: "@not a link" } }, resolveByHandle);
    expect(fields).toEqual([{ key: "motto", kind: "text", value: "@not a link" }]);
  });

  it("removes a field with null, and ignores null for a field that isn't there", () => {
    const { fields, errors } = applyFields(
      characterTemplate,
      { age: null, missing: null },
      resolveByHandle,
    );
    expect(errors).toEqual([]);
    expect(fields).toEqual([{ key: "location", kind: "entity", value: "", refType: "place" }]);
  });

  it("reports invalid keys, with a suggestion when one exists", () => {
    const { fields, errors } = applyFields(
      [],
      { "founding date": "1900", name: "x", "123": "y" },
      resolveByHandle,
    );
    expect(fields).toEqual([]);
    expect(errors).toEqual([
      '"123" isn\'t a valid field key: letters, digits and _, not starting with a digit, not "name".',
      '"founding date" isn\'t a valid field key (try "foundingdate"): letters, digits and _, not starting with a digit, not "name".',
      '"name" isn\'t a valid field key (try "name"): letters, digits and _, not starting with a digit, not "name".',
    ]);
  });

  it("reports refs that match nothing and leaves the link empty", () => {
    const { fields, errors } = applyFields([], { friend: "@nobody" }, resolveByHandle);
    expect(errors).toEqual(['No entity matches "@nobody".']);
    expect(fields).toEqual([{ key: "friend", kind: "entity", value: "" }]);
  });

  it("reports values that aren't a string, a list, { text } or null", () => {
    const { fields, errors } = applyFields([], { weird: { nested: 1 } }, resolveByHandle);
    expect(fields).toEqual([]);
    expect(errors).toEqual([
      'Field "weird": use a string, a list of refs, { "text": "..." }, or null.',
    ]);
  });
});
