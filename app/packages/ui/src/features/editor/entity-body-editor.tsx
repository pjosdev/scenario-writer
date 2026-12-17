import { useQueryClient } from "@tanstack/react-query";
import { Placeholder } from "@tiptap/extension-placeholder";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import type { Entity, EntitySummary, Project } from "@workspace/shared/api-types";
import { handleFor, STORY } from "@workspace/shared/model";
import type { ShortcutLetters } from "@workspace/shared/shortcuts";
import { useEffect, useEffectEvent, useImperativeHandle, useState, type Ref } from "react";

import { queryKeys } from "../api/query-keys.ts";
import { usePlatform } from "../app/app-providers.tsx";
import { useOpenEntity, useProjectEntities } from "../entities/use-project-entities.ts";
import { storedMediaSrc } from "../media/media-src.ts";
import { mediaKindOf, useUploadMedia } from "../media/use-entity-media.ts";
import { captureIntentForLetter } from "../shortcuts/entity-hotkeys.ts";
import { useShortcutLetters } from "../shortcuts/use-shortcut-letters.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import { CapturePopover, type CapturedEntity } from "./capture-popover.tsx";
import { EntityImage } from "./extensions/entity-image.ts";
import { ENTITY_MENTION_NODE_NAME, EntityMention } from "./extensions/entity-mention.tsx";
import { EntityShortcuts, type CaptureIntent } from "./extensions/entity-shortcuts.ts";
import { FIELD_REFERENCE_NODE_NAME, FieldReference } from "./extensions/field-reference.tsx";
import {
  InlineSuggest,
  type CaretCoordinates,
  type SuggestState,
} from "./extensions/inline-suggest.ts";
import { isTouchDevice } from "./is-touch-device.ts";
import { pauseCapitalisationAfterChip } from "./keyboard-capitalisation.ts";
import { SuggestList } from "./suggest-list.tsx";

/** What the rest of the entity page can ask the editor to do. */
export type EntityBodyEditorHandle = {
  /** Open the capture popover at the caret (the phone bar's buttons). */
  openCapture: (intent: CaptureIntent) => void;
  /** Type "@" at the caret, which opens the entity suggestions (the phone bar's @ button). */
  typeMentionTrigger: () => void;
  /** Select the first chip whose entity was deleted and scroll to it. */
  showFirstBrokenChip: () => void;
};

type EntityBodyEditorProps = {
  ref: Ref<EntityBodyEditorHandle>;
  entity: Entity;
  /** The text changed: save it soon. */
  onBodyChange: (body: unknown) => void;
  /** Save the text now (a chip for a just-created entity went in). */
  onSaveBodyNow: (body: unknown) => void;
  /** How many chips and field references point at deleted entities. */
  onBrokenChipCountChange: (brokenChipCount: number) => void;
};

type CaptureState = {
  intent: CaptureIntent;
  anchor: CaretCoordinates;
  /** The range of text the chip replaces (the selection, or the "@…" typed so far). */
  from: number;
  to: number;
  initialText: string;
};

const NOTES_PLACEHOLDER = "Notes, backstory, anything…";
const STORY_PLACEHOLDER_FOR_TOUCH =
  "Start writing… use the bar below to add something new, or type @ to link it.";
const STORY_PLACEHOLDER_FOR_KEYBOARD =
  "Start writing… type @ to link something, @name.field for a detail, or Ctrl+Alt + a letter to create one (see Shortcuts).";

/**
 * The text of an entity, with chips (links to entities) and live field references.
 * Type @ for suggestions, Ctrl+Alt + a letter to create an entity, paste or drop files to upload them.
 *
 * TipTap creates the editor once, so its callbacks never read React state: they read the project's
 * entities and types from the query cache, and get the editor from TipTap.
 */
export function EntityBodyEditor({
  ref,
  entity,
  onBodyChange,
  onSaveBodyNow,
  onBrokenChipCountChange,
}: EntityBodyEditorProps) {
  const projectId = useWorkspaceProjectId();
  const entitiesQuery = useProjectEntities(projectId);
  const queryClient = useQueryClient();
  const platform = usePlatform();
  const uploadMedia = useUploadMedia(entity.id);
  const openEntity = useOpenEntity();
  // Loads the person's shortcut letters into the cache, where the shortcut keys read them.
  useShortcutLetters();

  const [suggestState, setSuggestState] = useState<SuggestState | null>(null);
  const [captureState, setCaptureState] = useState<CaptureState | null>(null);

  function cachedEntities() {
    return queryClient.getQueryData<EntitySummary[]>(queryKeys.projectEntities(projectId));
  }

  function findEntity(entityId: string) {
    const entities = cachedEntities() ?? [];
    return entities.find((candidate) => candidate.id === entityId);
  }

  /** The `sexman` in `@sexman.age`: an exact handle first, then a handle only one entity starts with. */
  function findEntityIdByHandle(word: string) {
    const handle = handleFor(word);
    if (handle === "") {
      return undefined;
    }
    const entities = cachedEntities() ?? [];
    const exactMatch = entities.find((candidate) => handleFor(candidate.name) === handle);
    if (exactMatch) {
      return exactMatch.id;
    }
    const prefixMatches = entities.filter((candidate) =>
      handleFor(candidate.name).startsWith(handle),
    );
    if (prefixMatches.length === 1) {
      return prefixMatches[0]?.id;
    }
    return undefined;
  }

  function intentForLetter(letter: string): CaptureIntent | undefined {
    const projects = queryClient.getQueryData<Project[]>(queryKeys.projects) ?? [];
    const project = projects.find((candidate) => candidate.id === projectId);
    const shortcutLetters =
      queryClient.getQueryData<ShortcutLetters>(queryKeys.shortcutLetters) ?? {};
    return captureIntentForLetter(letter, project?.types ?? [], shortcutLetters);
  }

  /** Open the capture popover at the caret, prefilled with the selected text. */
  function openCapture(intent: CaptureIntent, editorToCaptureIn: Editor) {
    const { from, to } = editorToCaptureIn.state.selection;
    const caretCoordinates = editorToCaptureIn.view.coordsAtPos(from);
    let initialText = editorToCaptureIn.state.doc.textBetween(from, to, " ").trim();
    if (intent.mode === "search" && intent.text !== undefined) {
      initialText = intent.text;
    }
    setCaptureState({
      intent,
      anchor: {
        left: caretCoordinates.left,
        top: caretCoordinates.top,
        bottom: caretCoordinates.bottom,
      },
      from,
      to,
      initialText,
    });
  }

  /** A chip whose entity was deleted: select it and open Find with its old name. */
  function relinkBrokenChip(editorWithChip: Editor, position: number, label: string) {
    if (!editorWithChip.isEditable) {
      return;
    }
    editorWithChip.chain().focus().setNodeSelection(position).run();
    openCapture({ mode: "search", text: label, isRelinkingBrokenChip: true }, editorWithChip);
  }

  function reportBrokenChips(editorToCheck: Editor) {
    const entities = cachedEntities();
    if (!entities) {
      return;
    }
    const existingIds = new Set(entities.map((candidate) => candidate.id));
    const brokenPositions = findBrokenChipPositions(editorToCheck.state.doc, existingIds);
    onBrokenChipCountChange(brokenPositions.length);
  }

  /** Upload pasted or dropped files to this entity; the images also go into the text there. */
  async function uploadAndInsertImages(files: File[], view: EditorView, position: number) {
    const createdMedia = await uploadMedia.mutateAsync(files);
    const images = createdMedia.filter((media) => mediaKindOf(media.mime) === "image");
    if (images.length === 0) {
      return;
    }
    const imageNodeType = view.state.schema.nodes.image;
    if (!imageNodeType) {
      return;
    }
    const imageNodes = images.map((media) =>
      imageNodeType.create({ src: storedMediaSrc(media.id), alt: media.filename }),
    );
    const insertPosition = Math.min(position, view.state.doc.content.size);
    view.dispatch(view.state.tr.insert(insertPosition, imageNodes));
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false, code: false }),
      Placeholder.configure({ placeholder: placeholderFor(entity) }),
      EntityMention.configure({ onBrokenChipClick: relinkBrokenChip }),
      FieldReference.configure({ findEntity }),
      InlineSuggest.configure({ findEntityIdByHandle, onChange: setSuggestState }),
      EntityShortcuts.configure({ intentForLetter, onShortcut: openCapture }),
      EntityImage.configure({ mediaUrl: platform.mediaUrl }),
    ],
    content: documentOrNothing(entity.body),
    onCreate: ({ editor: createdEditor }) => {
      reportBrokenChips(createdEditor);
    },
    onUpdate: ({ editor: updatedEditor }) => {
      onBodyChange(updatedEditor.getJSON());
      reportBrokenChips(updatedEditor);
    },
    editorProps: {
      handlePaste: (view, event) => {
        const pastedFiles = [...(event.clipboardData?.files ?? [])];
        if (pastedFiles.length === 0) {
          return false;
        }
        event.preventDefault();
        void uploadAndInsertImages(pastedFiles, view, view.state.selection.from);
        return true;
      },
      handleDrop: (view, event, _slice, isMoveWithinEditor) => {
        const droppedFiles = [...(event.dataTransfer?.files ?? [])];
        if (isMoveWithinEditor || droppedFiles.length === 0) {
          return false;
        }
        event.preventDefault();
        const dropPosition = view.posAtCoords({ left: event.clientX, top: event.clientY });
        const position = dropPosition?.pos ?? view.state.selection.from;
        void uploadAndInsertImages(droppedFiles, view, position);
        return true;
      },
    },
  });

  // An entity deleted (or the list loading) can break or mend chips without the text changing.
  const recountBrokenChips = useEffectEvent(() => {
    reportBrokenChips(editor);
  });
  useEffect(() => {
    recountBrokenChips();
  }, [entitiesQuery.data]);

  // Removing the popover's focused input drops focus to <body>; put it back in the text.
  function refocusEditorSoon() {
    setTimeout(() => editor.view.focus(), 0);
  }

  function closeCapture() {
    setCaptureState(null);
    refocusEditorSoon();
  }

  function insertCapturedChip(capturedEntity: CapturedEntity) {
    if (!captureState) {
      return;
    }
    const { entity: capturedTarget, relation, shouldOpen, whenCreated } = capturedEntity;
    // Move focus off the popover's input before React removes it, so no keystroke after Save is lost.
    if (!shouldOpen) {
      editor.view.focus();
    }
    editor
      .chain()
      .insertContentAt({ from: captureState.from, to: captureState.to }, [
        {
          type: ENTITY_MENTION_NODE_NAME,
          attrs: {
            id: capturedTarget.id,
            type: capturedTarget.type,
            label: capturedTarget.name,
            relation,
          },
        },
        { type: "text", text: " " },
      ])
      .run();
    pauseCapitalisationAfterChip(editor);
    setCaptureState(null);
    if (!shouldOpen) {
      refocusEditorSoon();
    }

    // The server drops links to entities it doesn't have yet, so save the chip once the new
    // entity exists: then it shows this backlink as soon as it's opened.
    const whenTargetExists = whenCreated ?? Promise.resolve();
    void whenTargetExists.then(() => onSaveBodyNow(editor.getJSON()));
    if (shouldOpen) {
      openEntity(capturedTarget.id);
    }
  }

  function removeBrokenChip() {
    if (!captureState) {
      return;
    }
    editor.chain().focus().deleteRange({ from: captureState.from, to: captureState.to }).run();
    setCaptureState(null);
  }

  /** "Create …" in the @ list: the capture popover takes over the same range of text. */
  function createFromSuggestion(name: string, from: number, to: number) {
    if (!suggestState) {
      return;
    }
    setCaptureState({
      intent: { mode: "new" },
      anchor: suggestState.coordinates,
      from,
      to,
      initialText: name,
    });
  }

  useImperativeHandle(ref, () => ({
    openCapture(intent) {
      openCapture(intent, editor);
    },
    typeMentionTrigger() {
      // A space first if needed: the trigger wants "@" at the start of a word.
      const { from } = editor.state.selection;
      let characterBefore = "";
      if (from > 1) {
        characterBefore = editor.state.doc.textBetween(from - 1, from, " ", " ");
      }
      const needsSpace = characterBefore !== "" && !/\s/.test(characterBefore);
      const textToType = needsSpace ? " @" : "@";
      editor.chain().focus().insertContent(textToType).run();
    },
    showFirstBrokenChip() {
      const entities = cachedEntities() ?? [];
      const existingIds = new Set(entities.map((candidate) => candidate.id));
      const brokenPositions = findBrokenChipPositions(editor.state.doc, existingIds);
      const firstPosition = brokenPositions[0];
      if (firstPosition === undefined) {
        return;
      }
      editor.chain().focus().setNodeSelection(firstPosition).scrollIntoView().run();
    },
  }));

  return (
    <>
      <EditorContent editor={editor} className="entity-body-editor" />
      <OpenSuggestList
        suggestState={suggestState}
        isCaptureOpen={captureState !== null}
        editor={editor}
        openEntityId={entity.id}
        onCreateEntity={createFromSuggestion}
      />
      <OpenCapturePopover
        captureState={captureState}
        onCancel={closeCapture}
        onCapture={insertCapturedChip}
        onRemoveBrokenChip={removeBrokenChip}
      />
    </>
  );
}

function placeholderFor(entity: Entity) {
  if (entity.type !== STORY) {
    return NOTES_PLACEHOLDER;
  }
  if (isTouchDevice()) {
    return STORY_PLACEHOLDER_FOR_TOUCH;
  }
  return STORY_PLACEHOLDER_FOR_KEYBOARD;
}

/** The stored body as TipTap content: a document object, or nothing for an empty entity. */
function documentOrNothing(body: unknown) {
  if (typeof body === "object" && body !== null) {
    return body;
  }
  return undefined;
}

/** Positions of chips and field references whose entity no longer exists. */
function findBrokenChipPositions(document: ProseMirrorNode, existingIds: Set<string>) {
  const brokenPositions: number[] = [];
  document.descendants((node, position) => {
    const isChipOrReference =
      node.type.name === ENTITY_MENTION_NODE_NAME || node.type.name === FIELD_REFERENCE_NODE_NAME;
    if (!isChipOrReference) {
      return;
    }
    const entityId: unknown = node.attrs.id;
    if (typeof entityId === "string" && !existingIds.has(entityId)) {
      brokenPositions.push(position);
    }
  });
  return brokenPositions;
}

function OpenSuggestList({
  suggestState,
  isCaptureOpen,
  editor,
  openEntityId,
  onCreateEntity,
}: {
  suggestState: SuggestState | null;
  isCaptureOpen: boolean;
  editor: Editor;
  openEntityId: string;
  onCreateEntity: (name: string, from: number, to: number) => void;
}) {
  if (!suggestState || isCaptureOpen) {
    return null;
  }
  // A new trigger or query remounts the list, so the highlight starts at the top again.
  const triggerKey = `${suggestState.mode}-${suggestState.from}-${suggestState.query}`;
  return (
    <SuggestList
      key={triggerKey}
      suggestState={suggestState}
      editor={editor}
      openEntityId={openEntityId}
      onCreateEntity={onCreateEntity}
    />
  );
}

function OpenCapturePopover({
  captureState,
  onCancel,
  onCapture,
  onRemoveBrokenChip,
}: {
  captureState: CaptureState | null;
  onCancel: () => void;
  onCapture: (capturedEntity: CapturedEntity) => void;
  onRemoveBrokenChip: () => void;
}) {
  if (!captureState) {
    return null;
  }
  const { intent } = captureState;
  const isRelinking = intent.mode === "search" && intent.isRelinkingBrokenChip === true;
  return (
    <CapturePopover
      intent={intent}
      anchor={captureState.anchor}
      initialText={captureState.initialText}
      onCancel={onCancel}
      onCapture={onCapture}
      onRemoveBrokenChip={isRelinking ? onRemoveBrokenChip : undefined}
    />
  );
}
