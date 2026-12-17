import { describe, expect, it } from "vitest";

import {
  cleanKey,
  linkIds,
  sanitizeFields,
  sanitizeTypePatch,
  handleFor,
  startingFieldsFor,
  typeKeyFor,
  withLinkIds,
  type Field,
} from "./model";

describe("linkIds", () => {
  it("returns no ids for a text field", () => {
    const field: Field = { key: "age", kind: "text", value: "abc" };
    expect(linkIds(field)).toEqual([]);
  });

  it("splits, trims and drops empty ids", () => {
    const field: Field = { key: "enemies", kind: "entity", value: " one, ,two ,", multi: true };
    expect(linkIds(field)).toEqual(["one", "two"]);
  });
});

describe("withLinkIds", () => {
  it("keeps only the first id on a single-link field", () => {
    const field: Field = { key: "location", kind: "entity", value: "" };
    expect(withLinkIds(field, ["one", "two"]).value).toBe("one");
  });

  it("dedupes ids on a multi-link field", () => {
    const field: Field = { key: "enemies", kind: "entity", value: "", multi: true };
    expect(withLinkIds(field, ["one", " two", "one", ""]).value).toBe("one,two");
  });
});

describe("handleFor", () => {
  it("lowercases and strips everything but letters, digits and underscores", () => {
    expect(handleFor("Sex Man")).toBe("sexman");
    expect(handleFor("Clown College #2")).toBe("clowncollege2");
    expect(handleFor("snake_case")).toBe("snake_case");
  });
});

describe("cleanKey", () => {
  it("strips invalid characters and leading digits", () => {
    expect(cleanKey("founding date")).toBe("foundingdate");
    expect(cleanKey("1st place")).toBe("stplace");
  });
});

describe("typeKeyFor", () => {
  it("makes a key from the label", () => {
    expect(typeKeyFor("Secret Society", [])).toBe("secretsociety");
  });

  it("adds a number when the key is taken", () => {
    expect(typeKeyFor("Character", ["character", "character2"])).toBe("character3");
  });

  it("never returns story", () => {
    expect(typeKeyFor("Story", [])).toBe("story2");
  });

  it("falls back to 'type' for a label with no usable characters", () => {
    expect(typeKeyFor("!!!", [])).toBe("type");
  });
});

describe("startingFieldsFor", () => {
  it("returns copies, not the same field objects", () => {
    const typeDefinition = { fields: [{ key: "age", kind: "text" as const, value: "" }] };
    const copies = startingFieldsFor(typeDefinition);
    expect(copies).toEqual(typeDefinition.fields);
    expect(copies[0]).not.toBe(typeDefinition.fields[0]);
  });

  it("returns no fields for an unknown type", () => {
    expect(startingFieldsFor(undefined)).toEqual([]);
  });
});

describe("sanitizeFields", () => {
  it("returns nothing for input that isn't a list", () => {
    expect(sanitizeFields("nope")).toEqual([]);
    expect(sanitizeFields(null)).toEqual([]);
  });

  it("drops junk, invalid keys, duplicate keys and reserved keys", () => {
    const input = [
      null,
      42,
      { key: "founding date", kind: "text", value: "1900" },
      { key: "age", kind: "text", value: "52" },
      { key: "age", kind: "text", value: "53" },
      { key: "name", kind: "text", value: "Junichi" },
    ];
    expect(sanitizeFields(input)).toEqual([{ key: "age", kind: "text", value: "52" }]);
  });

  it("turns unknown kinds into text and non-string values into empty strings", () => {
    const input = [{ key: "age", kind: "number", value: 52 }];
    expect(sanitizeFields(input)).toEqual([{ key: "age", kind: "text", value: "" }]);
  });

  it("tidies link ids and keeps the multi flag", () => {
    const input = [{ key: "enemies", kind: "entity", value: "one, two,one", multi: true }];
    expect(sanitizeFields(input)).toEqual([
      { key: "enemies", kind: "entity", value: "one,two", multi: true },
    ]);
  });

  it("keeps refType only when it names one of the project's types", () => {
    const typeKeys = new Set(["place"]);
    const input = [
      { key: "location", kind: "entity", value: "", refType: "place" },
      { key: "home", kind: "entity", value: "", refType: "planet" },
      { key: "story", kind: "entity", value: "", refType: "story" },
    ];
    expect(sanitizeFields(input, typeKeys)).toEqual([
      { key: "location", kind: "entity", value: "", refType: "place" },
      { key: "home", kind: "entity", value: "" },
      { key: "story", kind: "entity", value: "" },
    ]);
  });

  it("accepts any key-shaped refType when the project's types aren't given", () => {
    const input = [{ key: "home", kind: "entity", value: "", refType: "planet" }];
    expect(sanitizeFields(input)).toEqual([
      { key: "home", kind: "entity", value: "", refType: "planet" },
    ]);
  });
});

describe("sanitizeTypePatch", () => {
  it("keeps valid properties and drops invalid ones", () => {
    const patch = sanitizeTypePatch(
      { label: "  Faction ", plural: "", icon: "flag", color: "not-a-colour" },
      new Set(),
    );
    expect(patch).toEqual({ label: "Faction", icon: "flag" });
  });

  it("clears the value of link fields in starting fields", () => {
    const patch = sanitizeTypePatch(
      { fields: [{ key: "leader", kind: "entity", value: "some-id", refType: "character" }] },
      new Set(["character"]),
    );
    expect(patch.fields).toEqual([
      { key: "leader", kind: "entity", value: "", refType: "character" },
    ]);
  });

  it("returns an empty patch for input that isn't an object", () => {
    expect(sanitizeTypePatch("nope", new Set())).toEqual({});
  });
});
