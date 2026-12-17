import type { EntityTypeDefinition } from "@workspace/shared/model";
import {
  FIND_SHORTCUT_ACTION,
  newEntityShortcutAction,
  type ShortcutLetters,
} from "@workspace/shared/shortcuts";

import type { CaptureIntent } from "../editor/extensions/entity-shortcuts.ts";

/** The letter that opens Find (search existing entities) until the person picks another. */
export const DEFAULT_FIND_LETTER = "F";

export type TypeHotkey = { letter: string; typeDefinition: EntityTypeDefinition };

/** The letter that opens Find. No type ever gets it. */
export function findHotkeyLetter(shortcutLetters: ShortcutLetters) {
  return shortcutLetters[FIND_SHORTCUT_ACTION] ?? DEFAULT_FIND_LETTER;
}

/**
 * Ctrl+Alt (⌘+Alt on a Mac) + a letter creates an entity of each type. A type gets the letter the person
 * chose for it (Settings > Keyboard shortcuts) unless something else already has it; every other type
 * gets the first letter of its name that no earlier type has taken, in sidebar order.
 */
export function typeHotkeys(
  projectTypes: EntityTypeDefinition[],
  shortcutLetters: ShortcutLetters = {},
): TypeHotkey[] {
  const takenLetters = new Set([findHotkeyLetter(shortcutLetters)]);

  // First the letters the person chose...
  const chosenLetterByTypeKey = new Map<string, string>();
  for (const typeDefinition of projectTypes) {
    const chosenLetter = shortcutLetters[newEntityShortcutAction(typeDefinition.key)];
    if (!chosenLetter) {
      continue;
    }
    if (takenLetters.has(chosenLetter)) {
      continue;
    }
    takenLetters.add(chosenLetter);
    chosenLetterByTypeKey.set(typeDefinition.key, chosenLetter);
  }

  // ...then every other type gets a free letter from its name.
  const hotkeys: TypeHotkey[] = [];
  for (const typeDefinition of projectTypes) {
    let letter = chosenLetterByTypeKey.get(typeDefinition.key);
    if (!letter) {
      letter = firstFreeLetter(typeDefinition.label, takenLetters);
    }
    if (!letter) {
      continue;
    }
    takenLetters.add(letter);
    hotkeys.push({ letter, typeDefinition });
  }
  return hotkeys;
}

/** What Ctrl+Alt + this letter opens: Find, a new entity of a type, or nothing. */
export function captureIntentForLetter(
  letter: string,
  projectTypes: EntityTypeDefinition[],
  shortcutLetters: ShortcutLetters = {},
): CaptureIntent | undefined {
  if (letter === findHotkeyLetter(shortcutLetters)) {
    return { mode: "search" };
  }
  const hotkey = typeHotkeys(projectTypes, shortcutLetters).find(
    (candidate) => candidate.letter === letter,
  );
  if (!hotkey) {
    return undefined;
  }
  return { mode: "new", type: hotkey.typeDefinition.key };
}

/** The first A–Z letter of a name that isn't taken yet. */
function firstFreeLetter(name: string, takenLetters: Set<string>) {
  const uppercaseName = name.toUpperCase();
  for (let i = 0; i < uppercaseName.length; i++) {
    const character = uppercaseName.charAt(i);
    const isLetter = /[A-Z]/.test(character);
    if (isLetter && !takenLetters.has(character)) {
      return character;
    }
  }
  return undefined;
}

/** "⌘" on a Mac, "Ctrl" everywhere else. */
export function modifierKeyLabel() {
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  if (isMac) {
    return "⌘";
  }
  return "Ctrl";
}
