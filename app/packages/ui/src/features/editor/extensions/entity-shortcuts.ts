// Ctrl+Alt (or ⌘+Alt) + a letter opens the capture popover: F finds an existing entity, every type
// has a letter that creates one (see typeHotkeys).
//
// Matched on event.code, so it works whatever the keyboard layout. On Windows Ctrl+Alt is AltGr,
// which would otherwise turn Ctrl+Alt+E into an accented character on UK and EU layouts.
import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EntityTypeKey } from "@workspace/shared/model";

/**
 * What the capture popover opens as. "new" may name a type (otherwise it starts on the first one).
 * "search" can start with some text; `isRelinkingBrokenChip` also offers removing the chip.
 */
export type CaptureIntent =
  | { mode: "new"; type?: EntityTypeKey }
  | { mode: "search"; text?: string; isRelinkingBrokenChip?: boolean };

type EntityShortcutsOptions = {
  /** The intent for a letter pressed with Ctrl+Alt, or undefined if the letter isn't a shortcut. */
  intentForLetter: (letter: string) => CaptureIntent | undefined;
  onShortcut: (intent: CaptureIntent, editor: Editor) => void;
};

const LETTER_KEY_CODE_PATTERN = /^Key[A-Z]$/;

/** The letter pressed: from event.code when there is one (some synthetic events only have `key`). */
function pressedLetter(event: KeyboardEvent) {
  if (LETTER_KEY_CODE_PATTERN.test(event.code)) {
    return event.code.slice("Key".length);
  }
  return event.key.toUpperCase();
}

export const EntityShortcuts = Extension.create<EntityShortcutsOptions>({
  name: "entityShortcuts",
  // Runs before StarterKit's keymaps (Mod-Alt-c toggles a code block by default).
  priority: 1000,

  addOptions() {
    return { intentForLetter: () => undefined, onShortcut: () => {} };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    const editor = this.editor;
    return [
      new Plugin({
        key: new PluginKey("entityShortcuts"),
        props: {
          handleKeyDown: (_view, event) => {
            const isControlOrCommand = event.ctrlKey || event.metaKey;
            const isShortcutChord = isControlOrCommand && event.altKey && !event.shiftKey;
            if (!isShortcutChord) {
              return false;
            }
            const intent = options.intentForLetter(pressedLetter(event));
            if (!intent) {
              return false;
            }
            event.preventDefault();
            options.onShortcut(intent, editor);
            return true;
          },
        },
      }),
    ];
  },
});
