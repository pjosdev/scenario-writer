import { describe, expect, it } from "vitest";

import { sanitizeShortcutLetters } from "./shortcuts";

describe("sanitizeShortcutLetters", () => {
  it("keeps Find and New <type> actions with one A–Z letter", () => {
    expect(sanitizeShortcutLetters({ find: "K", "new:character": "C" })).toEqual({
      find: "K",
      "new:character": "C",
    });
  });

  it("drops anything else, and a letter used twice", () => {
    const letters = sanitizeShortcutLetters({
      find: "F",
      "new:event": "F",
      "new:place": "pp",
      "new:Bad Key": "B",
      other: "O",
    });
    expect(letters).toEqual({ find: "F" });
  });

  it("gives nothing for a body that isn't an object", () => {
    expect(sanitizeShortcutLetters(["F"])).toEqual({});
    expect(sanitizeShortcutLetters(null)).toEqual({});
  });
});
