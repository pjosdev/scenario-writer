import { DEFAULT_TYPES } from "@workspace/shared/model";
import { describe, expect, it } from "vitest";

import { captureIntentForLetter, typeHotkeys } from "./entity-hotkeys";

describe("typeHotkeys", () => {
  it("gives each type the first free letter of its name", () => {
    const letters = typeHotkeys(DEFAULT_TYPES).map((hotkey) => hotkey.letter);
    expect(letters).toEqual(["C", "E", "P"]);
  });

  it("never gives a type F (Find)", () => {
    const factionType = { ...DEFAULT_TYPES[0], key: "faction", label: "Faction" };
    const [factionHotkey] = typeHotkeys([factionType]);
    expect(factionHotkey?.letter).toBe("A");
  });
});

describe("typeHotkeys with chosen letters", () => {
  it("uses a chosen letter, and the rest keep theirs", () => {
    const letters = typeHotkeys(DEFAULT_TYPES, { "new:place": "L" }).map((hotkey) => hotkey.letter);
    expect(letters).toEqual(["C", "E", "L"]);
  });

  it("frees F when Find moves, but never gives a type Find's letter", () => {
    const fighterType = { ...DEFAULT_TYPES[0], key: "fighter", label: "Fighter" };
    const [fighterHotkey] = typeHotkeys([fighterType], { find: "K" });
    expect(fighterHotkey?.letter).toBe("F");
    const [blockedHotkey] = typeHotkeys([fighterType], { find: "F", "new:fighter": "F" });
    expect(blockedHotkey?.letter).toBe("I");
  });

  it("lets a chosen letter win over another type's default", () => {
    const letters = typeHotkeys(DEFAULT_TYPES, { "new:place": "C" }).map((hotkey) => hotkey.letter);
    expect(letters).toEqual(["H", "E", "C"]);
  });
});

describe("captureIntentForLetter", () => {
  it("follows a moved Find", () => {
    expect(captureIntentForLetter("K", DEFAULT_TYPES, { find: "K" })).toEqual({ mode: "search" });
    expect(captureIntentForLetter("F", DEFAULT_TYPES, { find: "K" })).toBeUndefined();
  });

  it("opens Find for F", () => {
    expect(captureIntentForLetter("F", DEFAULT_TYPES)).toEqual({ mode: "search" });
  });

  it("creates the type a letter belongs to", () => {
    expect(captureIntentForLetter("P", DEFAULT_TYPES)).toEqual({ mode: "new", type: "place" });
  });

  it("does nothing for a letter no type has", () => {
    expect(captureIntentForLetter("Z", DEFAULT_TYPES)).toBeUndefined();
  });
});
