// Phone keyboards (Gboard on Android) capitalise the word typed right after the editor inserts a chip:
// they don't see the sentence before the cursor once the editor has changed the text itself, so they
// treat it as the start of one (w3c/editing#548). So after a chip goes in on a touch device,
// auto-capitalisation is switched off until that next word is finished, then back on for sentences.
// Chrome restarts the keyboard when `autocapitalize` changes, so it picks up each switch at once.
import type { Editor } from "@tiptap/core";

import { isTouchDevice } from "./is-touch-device.ts";

// A space, punctuation or a new line ends the word typed after the chip.
const WORD_END_PATTERN = /[\s.,!?;:]/;

// The listener waiting to switch it back on, per editor, so two chips in a row don't stack two.
const waitingListenerByEditorElement = new WeakMap<HTMLElement, (event: Event) => void>();

export function pauseCapitalisationAfterChip(editor: Editor) {
  if (!isTouchDevice()) {
    return;
  }
  const editorElement = editor.view.dom;
  editorElement.setAttribute("autocapitalize", "off");

  const earlierListener = waitingListenerByEditorElement.get(editorElement);
  if (earlierListener) {
    editorElement.removeEventListener("input", earlierListener);
  }

  function resumeAfterNextWord(event: Event) {
    const inputEvent = event as InputEvent;
    const typedText = inputEvent.data ?? "";
    const isNewLine = inputEvent.inputType === "insertParagraph";
    const endsTheWord = isNewLine || WORD_END_PATTERN.test(typedText);
    if (!endsTheWord) {
      return;
    }
    editorElement.setAttribute("autocapitalize", "sentences");
    editorElement.removeEventListener("input", resumeAfterNextWord);
    waitingListenerByEditorElement.delete(editorElement);
  }

  editorElement.addEventListener("input", resumeAfterNextWord);
  waitingListenerByEditorElement.set(editorElement, resumeAfterNextWord);
}
