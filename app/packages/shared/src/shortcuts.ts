// The letters a person has chosen for their shortcuts (Ctrl+Alt, ⌘+Alt on a Mac, + a letter), stored on the
// server so every client uses the same ones. Shared by the server (to clean what it's sent) and the UI.

/** Opens Find (search existing entities). */
export const FIND_SHORTCUT_ACTION = "find";

/** Creates an entity of this type. Types with the same key share it across projects. */
export function newEntityShortcutAction(typeKey: string) {
  return `new:${typeKey}`;
}

/** Each action's letter, e.g. { find: "F", "new:character": "C" }. Actions not in it use their default. */
export type ShortcutLetters = Record<string, string>;

const SHORTCUT_ACTION_PATTERN = /^(find|new:[a-z0-9]{1,40})$/;
const SHORTCUT_LETTER_PATTERN = /^[A-Z]$/;
const MOST_SHORTCUTS = 200;

/**
 * Clean up shortcut letters that came from outside (a request body) so they're safe to store: only known
 * kinds of action, one A–Z letter each, and no letter used twice (the first action keeps it).
 */
export function sanitizeShortcutLetters(input: unknown): ShortcutLetters {
  const isPlainObject = typeof input === "object" && input !== null && !Array.isArray(input);
  if (!isPlainObject) {
    return {};
  }

  const cleanLetters: ShortcutLetters = {};
  const usedLetters = new Set<string>();
  const entries = Object.entries(input).slice(0, MOST_SHORTCUTS);
  for (const [action, letter] of entries) {
    const isValidAction = SHORTCUT_ACTION_PATTERN.test(action);
    const isValidLetter = typeof letter === "string" && SHORTCUT_LETTER_PATTERN.test(letter);
    if (!isValidAction || !isValidLetter) {
      continue;
    }
    if (usedLetters.has(letter)) {
      continue;
    }
    usedLetters.add(letter);
    cleanLetters[action] = letter;
  }
  return cleanLetters;
}
