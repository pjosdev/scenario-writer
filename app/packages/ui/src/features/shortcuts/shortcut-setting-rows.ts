import type { Project } from "@workspace/shared/api-types";
import {
  FIND_SHORTCUT_ACTION,
  newEntityShortcutAction,
  type ShortcutLetters,
} from "@workspace/shared/shortcuts";

import { findHotkeyLetter, typeHotkeys } from "./entity-hotkeys.ts";

/** One shortcut on the Keyboard shortcuts settings page. */
export type ShortcutSettingRow = {
  action: string;
  label: string;
  /** The letter it uses now: the chosen one, or its default. */
  letter: string;
  /** The projects whose types it creates (none for Find, which works everywhere). */
  projectNames: string[];
  /** Whether the person chose this letter (so it can go back to the default). */
  isChosen: boolean;
};

/**
 * Find, then a "New <Type>" row for each type across the person's projects. Types with the same key share
 * a shortcut, so they're one row; its letter is the one it gets in the first project that has it.
 */
export function shortcutSettingRows(
  projects: Project[],
  shortcutLetters: ShortcutLetters,
): ShortcutSettingRow[] {
  const findLetter = findHotkeyLetter(shortcutLetters);
  const findRow: ShortcutSettingRow = {
    action: FIND_SHORTCUT_ACTION,
    label: "Find",
    letter: findLetter,
    projectNames: [],
    isChosen: shortcutLetters[FIND_SHORTCUT_ACTION] === findLetter,
  };

  const typeRowsByAction = new Map<string, ShortcutSettingRow>();
  for (const project of projects) {
    for (const hotkey of typeHotkeys(project.types, shortcutLetters)) {
      const action = newEntityShortcutAction(hotkey.typeDefinition.key);
      const existingRow = typeRowsByAction.get(action);
      if (existingRow) {
        existingRow.projectNames.push(project.name);
        continue;
      }
      typeRowsByAction.set(action, {
        action,
        label: `New ${hotkey.typeDefinition.label}`,
        letter: hotkey.letter,
        projectNames: [project.name],
        isChosen: shortcutLetters[action] === hotkey.letter,
      });
    }
  }

  return [findRow, ...typeRowsByAction.values()];
}

/** Another shortcut that already uses this letter, if there is one. */
export function rowUsingLetter(rows: ShortcutSettingRow[], action: string, letter: string) {
  return rows.find((row) => row.action !== action && row.letter === letter);
}

/** The chosen letters without this action's, so it goes back to its default. */
export function lettersWithout(shortcutLetters: ShortcutLetters, action: string): ShortcutLetters {
  const remainingEntries = Object.entries(shortcutLetters).filter(
    ([chosenAction]) => chosenAction !== action,
  );
  return Object.fromEntries(remainingEntries);
}
