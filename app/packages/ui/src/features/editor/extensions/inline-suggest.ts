// Inline autocomplete, driven by what's just before the caret:
//   "@sex"          entity mode, query "sex"
//   "@sexman.ag"    field mode for the entity whose handle matches "sexman", query "ag"
//   [chip].ag       field mode for that chip's entity (also "[chip] .ag")
// It never takes focus: while it's open the editor forwards the arrow keys, Enter and Tab to it.
import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

import { ENTITY_MENTION_NODE_NAME } from "./entity-mention.tsx";

export type CaretCoordinates = { left: number; top: number; bottom: number };

export type SuggestState =
  | { mode: "entity"; query: string; from: number; to: number; coordinates: CaretCoordinates }
  | {
      mode: "field";
      entityId: string;
      query: string;
      from: number;
      to: number;
      coordinates: CaretCoordinates;
    };

type InlineSuggestOptions = {
  /** The id of the entity whose @handle matches a word, if there is one. */
  findEntityIdByHandle: (word: string) => string | undefined;
  onChange: (suggestState: SuggestState | null) => void;
};

/** A navigation key for the open list. Returns true if the list used it. */
export type SuggestKeyHandler = (key: string) => boolean;

// The suggestion list (React) registers itself here while it's showing, so the editor can send it
// the arrow keys, Enter and Tab.
const suggestKeyHandlers = new WeakMap<Editor, SuggestKeyHandler>();

export function setSuggestKeyHandler(editor: Editor, handleKey: SuggestKeyHandler) {
  suggestKeyHandlers.set(editor, handleKey);
}

export function clearSuggestKeyHandler(editor: Editor) {
  suggestKeyHandlers.delete(editor);
}

const NAVIGATION_KEYS = ["ArrowDown", "ArrowUp", "Enter", "Tab"];

// Chips and other inline nodes stand in the text as this character.
const INLINE_NODE_PLACEHOLDER = "￼";
const ENTITY_TRIGGER_PATTERN = /(?:^|[\s([{"'“‘])@([A-Za-z0-9_]*)$/;
const HANDLE_FIELD_TRIGGER_PATTERN = /(?:^|[\s([{"'“‘])@([A-Za-z0-9_]+)\.([A-Za-z0-9_]*)$/;
// Allows the one space inserted after a chip, so "[Mary] ." works without a backspace.
const CHIP_FIELD_TRIGGER_PATTERN = /￼ ?\.([A-Za-z0-9_]*)$/;

// Lets a click on the list land before the list hides when the editor loses focus.
const HIDE_ON_BLUR_DELAY_MILLISECONDS = 150;

function findSuggestState(
  view: EditorView,
  findEntityIdByHandle: InlineSuggestOptions["findEntityIdByHandle"],
): SuggestState | null {
  const { selection, doc } = view.state;
  if (!selection.empty) {
    return null;
  }
  const caret = selection.$from;
  if (!caret.parent.isTextblock) {
    return null;
  }

  const textBeforeCaret = caret.parent.textBetween(
    0,
    caret.parentOffset,
    undefined,
    INLINE_NODE_PLACEHOLDER,
  );
  const paragraphStart = caret.start();
  const to = caret.pos;

  function coordinatesAt(position: number): CaretCoordinates {
    const coordinates = view.coordsAtPos(position);
    return { left: coordinates.left, top: coordinates.top, bottom: coordinates.bottom };
  }

  const handleFieldMatch = HANDLE_FIELD_TRIGGER_PATTERN.exec(textBeforeCaret);
  if (handleFieldMatch) {
    const handle = handleFieldMatch[1] ?? "";
    const fieldQuery = handleFieldMatch[2] ?? "";
    const entityId = findEntityIdByHandle(handle);
    if (!entityId) {
      return null;
    }
    const from = paragraphStart + handleFieldMatch.index + handleFieldMatch[0].indexOf("@");
    return {
      mode: "field",
      entityId,
      query: fieldQuery,
      from,
      to,
      coordinates: coordinatesAt(from),
    };
  }

  const chipFieldMatch = CHIP_FIELD_TRIGGER_PATTERN.exec(textBeforeCaret);
  if (chipFieldMatch) {
    const from = paragraphStart + chipFieldMatch.index;
    const chipNode = doc.nodeAt(from);
    if (chipNode?.type.name !== ENTITY_MENTION_NODE_NAME) {
      return null;
    }
    const entityId = String(chipNode.attrs.id);
    const fieldQuery = chipFieldMatch[1] ?? "";
    return {
      mode: "field",
      entityId,
      query: fieldQuery,
      from,
      to,
      coordinates: coordinatesAt(from),
    };
  }

  const entityMatch = ENTITY_TRIGGER_PATTERN.exec(textBeforeCaret);
  if (entityMatch) {
    const from = paragraphStart + entityMatch.index + entityMatch[0].indexOf("@");
    const entityQuery = entityMatch[1] ?? "";
    return { mode: "entity", query: entityQuery, from, to, coordinates: coordinatesAt(from) };
  }
  return null;
}

function isSameSuggestState(first: SuggestState | null, second: SuggestState | null) {
  if (first === second) {
    return true;
  }
  if (!first || !second) {
    return false;
  }
  const isSameTrigger =
    first.mode === second.mode &&
    first.from === second.from &&
    first.to === second.to &&
    first.query === second.query;
  if (!isSameTrigger) {
    return false;
  }
  if (first.mode === "field" && second.mode === "field") {
    return first.entityId === second.entityId;
  }
  return true;
}

export const InlineSuggest = Extension.create<InlineSuggestOptions>({
  name: "inlineSuggest",
  priority: 900,

  addOptions() {
    return {
      findEntityIdByHandle: () => undefined,
      onChange: () => {},
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    const editor = this.editor;
    let currentState: SuggestState | null = null;
    // Escape hides the list until the caret leaves the trigger it was dismissed at.
    let dismissedAtPosition: number | null = null;

    function publish(nextState: SuggestState | null) {
      if (isSameSuggestState(currentState, nextState)) {
        return;
      }
      currentState = nextState;
      options.onChange(nextState);
    }

    return [
      new Plugin({
        key: new PluginKey("inlineSuggest"),
        view: () => ({
          update: (view) => {
            if (!view.hasFocus()) {
              publish(null);
              return;
            }
            const nextState = findSuggestState(view, options.findEntityIdByHandle);
            const hasLeftDismissedTrigger = !nextState || nextState.from !== dismissedAtPosition;
            if (hasLeftDismissedTrigger) {
              dismissedAtPosition = null;
            }
            const isDismissed = nextState !== null && nextState.from === dismissedAtPosition;
            if (isDismissed) {
              publish(null);
            } else {
              publish(nextState);
            }
          },
          destroy: () => publish(null),
        }),
        props: {
          handleKeyDown: (_view, event) => {
            if (!currentState) {
              return false;
            }
            if (event.key === "Escape") {
              dismissedAtPosition = currentState.from;
              publish(null);
              return true;
            }
            if (!NAVIGATION_KEYS.includes(event.key)) {
              return false;
            }
            const handleKey = suggestKeyHandlers.get(editor);
            const wasHandled = handleKey?.(event.key) ?? false;
            if (wasHandled) {
              event.preventDefault();
            }
            return wasHandled;
          },
          handleDOMEvents: {
            blur: () => {
              setTimeout(() => publish(null), HIDE_ON_BLUR_DELAY_MILLISECONDS);
              return false;
            },
          },
        },
      }),
    ];
  },
});
