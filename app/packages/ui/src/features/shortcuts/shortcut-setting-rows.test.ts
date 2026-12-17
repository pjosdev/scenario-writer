import type { Project } from "@workspace/shared/api-types";
import { DEFAULT_TYPES } from "@workspace/shared/model";
import { describe, expect, it } from "vitest";

import { lettersWithout, rowUsingLetter, shortcutSettingRows } from "./shortcut-setting-rows";

function projectNamed(name: string, types = DEFAULT_TYPES) {
  return { id: name, name, types } as unknown as Project;
}

describe("shortcutSettingRows", () => {
  it("lists Find, then one row per type key across projects", () => {
    const rows = shortcutSettingRows([projectNamed("One"), projectNamed("Two")], {});
    expect(rows.map((row) => `${row.label}=${row.letter}`)).toEqual([
      "Find=F",
      "New Character=C",
      "New Event=E",
      "New Place=P",
    ]);
    expect(rows[1]?.projectNames).toEqual(["One", "Two"]);
  });

  it("marks letters the person chose", () => {
    const rows = shortcutSettingRows([projectNamed("One")], { "new:place": "L" });
    const placeRow = rows.find((row) => row.action === "new:place");
    expect(placeRow?.letter).toBe("L");
    expect(placeRow?.isChosen).toBe(true);
    expect(rows[0]?.isChosen).toBe(false);
  });
});

describe("rowUsingLetter", () => {
  it("finds another shortcut with that letter, never the one being changed", () => {
    const rows = shortcutSettingRows([projectNamed("One")], {});
    expect(rowUsingLetter(rows, "new:place", "E")?.label).toBe("New Event");
    expect(rowUsingLetter(rows, "new:place", "P")).toBeUndefined();
  });
});

describe("lettersWithout", () => {
  it("drops one action's letter", () => {
    expect(lettersWithout({ find: "K", "new:place": "L" }, "find")).toEqual({ "new:place": "L" });
  });
});
