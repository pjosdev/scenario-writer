import { useQueryClient } from "@tanstack/react-query";
import type { Editor } from "@tiptap/react";
import type { EntitySummary } from "@workspace/shared/api-types";
import {
  FIELD_KEY_PATTERN,
  handleFor,
  linkIds,
  RESERVED_KEYS,
  type Field,
} from "@workspace/shared/model";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { useApiClient } from "../app/app-providers.tsx";
import { storeEntitySummary, useProjectEntities } from "../entities/use-project-entities.ts";
import { useTypeDefinition } from "../types/type-definitions.ts";
import { TypeIcon } from "../types/type-icon.tsx";
import { typeColorClasses } from "../types/type-styles.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import { ENTITY_MENTION_NODE_NAME } from "./extensions/entity-mention.tsx";
import { FIELD_REFERENCE_NODE_NAME } from "./extensions/field-reference.tsx";
import {
  clearSuggestKeyHandler,
  setSuggestKeyHandler,
  type SuggestState,
} from "./extensions/inline-suggest.ts";
import { isTouchDevice } from "./is-touch-device.ts";
import { pauseCapitalisationAfterChip } from "./keyboard-capitalisation.ts";

type SuggestItem =
  | { kind: "entity"; entity: EntitySummary }
  | { kind: "create-entity"; name: string }
  | { kind: "field"; key: string; preview: string; isEmpty: boolean }
  | { kind: "add-field"; key: string };

type SuggestListProps = {
  suggestState: SuggestState;
  editor: Editor;
  /** The entity being edited: it isn't offered as a chip in its own text. */
  openEntityId: string;
  /** "Create X…" hands over to the capture popover, over the same range of text. */
  onCreateEntity: (name: string, from: number, to: number) => void;
};

const MAX_ENTITY_SUGGESTIONS = 8;
/** Pixels between the line of text and the list. */
const GAP_FROM_LINE = 6;
const LIST_WIDTH = 300;

/** The list under "@…" (entities to link) and "@name.…" (fields to reference). */
export function SuggestList({
  suggestState,
  editor,
  openEntityId,
  onCreateEntity,
}: SuggestListProps) {
  const projectId = useWorkspaceProjectId();
  const entitiesQuery = useProjectEntities(projectId);
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [opensAbove, setOpensAbove] = useState(false);
  const listElement = useRef<HTMLDivElement>(null);

  const entities = entitiesQuery.data ?? [];
  const fieldOwner = findFieldOwner(suggestState, entities);
  const items = buildSuggestItems(suggestState, entities, openEntityId, fieldOwner);

  function insertChip(entity: EntitySummary) {
    editor
      .chain()
      .focus()
      .insertContentAt({ from: suggestState.from, to: suggestState.to }, [
        {
          type: ENTITY_MENTION_NODE_NAME,
          attrs: { id: entity.id, type: entity.type, label: entity.name, relation: null },
        },
        { type: "text", text: " " },
      ])
      .run();
    pauseCapitalisationAfterChip(editor);
  }

  function insertFieldReference(owner: EntitySummary, fieldKey: string) {
    editor
      .chain()
      .focus()
      .insertContentAt(
        { from: suggestState.from, to: suggestState.to },
        {
          type: FIELD_REFERENCE_NODE_NAME,
          attrs: {
            id: owner.id,
            key: fieldKey,
            type: owner.type,
            label: `${owner.name}.${fieldKey}`,
          },
        },
      )
      .run();
    pauseCapitalisationAfterChip(editor);
  }

  /** Give the entity a new, empty text field, then reference it. */
  function addFieldAndReferenceIt(owner: EntitySummary, fieldKey: string) {
    const newField: Field = { key: fieldKey, kind: "text", value: "" };
    const fieldsWithNewOne = [...owner.fields, newField];
    storeEntitySummary(queryClient, { ...owner, fields: fieldsWithNewOne });
    void apiClient.entities.update(owner.id, { fields: fieldsWithNewOne });
    insertFieldReference(owner, fieldKey);
  }

  function choose(item: SuggestItem) {
    if (item.kind === "entity") {
      insertChip(item.entity);
      return;
    }
    if (item.kind === "create-entity") {
      onCreateEntity(item.name, suggestState.from, suggestState.to);
      return;
    }
    if (!fieldOwner) {
      return;
    }
    if (item.kind === "add-field") {
      addFieldAndReferenceIt(fieldOwner, item.key);
      return;
    }
    insertFieldReference(fieldOwner, item.key);
  }

  /** Tab on an entity completes the text to "@handle", so you can go on typing ".field". */
  function completeHandle(entity: EntitySummary) {
    editor
      .chain()
      .focus()
      .insertContentAt({ from: suggestState.from + 1, to: suggestState.to }, handleFor(entity.name))
      .run();
  }

  /** Arrow keys, Enter and Tab, forwarded by the editor while the list is showing. */
  function handleKey(key: string) {
    if (items.length === 0) {
      return false;
    }
    const highlightedItem = items[highlightedIndex] ?? items[0];
    if (!highlightedItem) {
      return false;
    }
    if (key === "ArrowDown") {
      setHighlightedIndex((index) => (index + 1) % items.length);
      return true;
    }
    if (key === "ArrowUp") {
      setHighlightedIndex((index) => (index - 1 + items.length) % items.length);
      return true;
    }
    if (key === "Enter") {
      choose(highlightedItem);
      return true;
    }
    if (key === "Tab") {
      if (suggestState.mode === "entity" && highlightedItem.kind === "entity") {
        completeHandle(highlightedItem.entity);
      } else {
        choose(highlightedItem);
      }
      return true;
    }
    return false;
  }

  // Tell the editor where to send the keys while this list is showing.
  useEffect(() => {
    setSuggestKeyHandler(editor, handleKey);
    return () => {
      clearSuggestKeyHandler(editor);
    };
  });

  // Open below the line, unless it would run off the bottom of what's visible (the window minus
  // the phone keyboard and the mobile editing bar) and there's more room above. Measured before paint.
  useLayoutEffect(() => {
    const element = listElement.current;
    if (!element) {
      return;
    }
    const visibleBottom = visibleViewportBottom();
    const roomBelow = visibleBottom - suggestState.coordinates.bottom - GAP_FROM_LINE;
    const roomAbove = suggestState.coordinates.top - GAP_FROM_LINE;
    const doesNotFitBelow = element.offsetHeight > roomBelow;
    setOpensAbove(doesNotFitBelow && roomAbove > roomBelow);
  }, [suggestState.coordinates.top, suggestState.coordinates.bottom, items.length]);

  if (items.length === 0) {
    return null;
  }

  const left = Math.min(suggestState.coordinates.left, window.innerWidth - LIST_WIDTH);
  let verticalPosition: { top: number } | { bottom: number } = {
    top: suggestState.coordinates.bottom + GAP_FROM_LINE,
  };
  if (opensAbove) {
    verticalPosition = {
      bottom: window.innerHeight - suggestState.coordinates.top + GAP_FROM_LINE,
    };
  }

  return (
    <div
      ref={listElement}
      className="fixed z-40 flex w-72 flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg"
      // oxlint-disable-next-line react/forbid-dom-props -- positioned at the caret, which only JS knows
      style={{ left, ...verticalPosition }}
      onMouseDown={(event) => event.preventDefault()}
    >
      <FieldOwnerHeading owner={fieldOwner} />
      <ul role="listbox" className="flex flex-col p-1.5">
        {items.map((item, index) => (
          <SuggestRow
            key={suggestItemKey(item)}
            item={item}
            isHighlighted={index === highlightedIndex}
            ownerName={fieldOwner?.name ?? ""}
            onHighlight={() => setHighlightedIndex(index)}
            onChoose={() => choose(item)}
          />
        ))}
      </ul>
      <SuggestHint mode={suggestState.mode} />
    </div>
  );
}

function visibleViewportBottom() {
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
  const mobileBar = document.querySelector("[data-mobile-editing-bar]");
  const mobileBarHeight = mobileBar?.getBoundingClientRect().height ?? 0;
  return viewportHeight - mobileBarHeight;
}

/** In field mode: the entity whose fields are listed. */
function findFieldOwner(suggestState: SuggestState, entities: EntitySummary[]) {
  if (suggestState.mode !== "field") {
    return undefined;
  }
  return entities.find((entity) => entity.id === suggestState.entityId);
}

function buildSuggestItems(
  suggestState: SuggestState,
  entities: EntitySummary[],
  openEntityId: string,
  fieldOwner: EntitySummary | undefined,
): SuggestItem[] {
  if (suggestState.mode === "entity") {
    return buildEntityItems(suggestState.query, entities, openEntityId);
  }
  if (!fieldOwner) {
    return [];
  }
  return buildFieldItems(suggestState.query, fieldOwner, entities);
}

/** Entities whose name or handle contains the query (handle matches first), then "Create …". */
function buildEntityItems(
  query: string,
  entities: EntitySummary[],
  openEntityId: string,
): SuggestItem[] {
  const lowercaseQuery = query.toLowerCase();
  const otherEntities = entities.filter((entity) => entity.id !== openEntityId);

  let matchingEntities: EntitySummary[];
  if (lowercaseQuery === "") {
    matchingEntities = otherEntities.toSorted((first, second) =>
      second.updatedAt.localeCompare(first.updatedAt),
    );
  } else {
    const containingQuery = otherEntities.filter((entity) => {
      const handleContains = handleFor(entity.name).includes(lowercaseQuery);
      const nameContains = entity.name.toLowerCase().includes(lowercaseQuery);
      return handleContains || nameContains;
    });
    matchingEntities = containingQuery.toSorted((first, second) => {
      const firstStartsWithQuery = Number(handleFor(first.name).startsWith(lowercaseQuery));
      const secondStartsWithQuery = Number(handleFor(second.name).startsWith(lowercaseQuery));
      return secondStartsWithQuery - firstStartsWithQuery;
    });
  }

  const items: SuggestItem[] = matchingEntities
    .slice(0, MAX_ENTITY_SUGGESTIONS)
    .map((entity) => ({ kind: "entity", entity }));
  if (lowercaseQuery !== "") {
    items.push({ kind: "create-entity", name: query });
  }
  return items;
}

/** The owner's fields whose key contains the query ("name" always first), then "Add field …". */
function buildFieldItems(
  query: string,
  owner: EntitySummary,
  entities: EntitySummary[],
): SuggestItem[] {
  const lowercaseQuery = query.toLowerCase();
  const nameItem: SuggestItem = { kind: "field", key: "name", preview: owner.name, isEmpty: false };
  const fieldItems: SuggestItem[] = owner.fields
    .filter((field) => field.key !== "")
    .map((field) => ({
      kind: "field",
      key: field.key,
      preview: fieldPreview(field, entities),
      isEmpty: field.value === "",
    }));
  const allFieldItems = [nameItem, ...fieldItems];

  const matchingItems = allFieldItems
    .filter((item) => item.kind === "field" && item.key.toLowerCase().includes(lowercaseQuery))
    .toSorted((first, second) => {
      const firstStartsWithQuery = Number(itemKey(first).toLowerCase().startsWith(lowercaseQuery));
      const secondStartsWithQuery = Number(
        itemKey(second).toLowerCase().startsWith(lowercaseQuery),
      );
      return secondStartsWithQuery - firstStartsWithQuery;
    });

  const fieldAlreadyExists = allFieldItems.some(
    (item) => itemKey(item).toLowerCase() === lowercaseQuery,
  );
  const isValidNewKey = FIELD_KEY_PATTERN.test(query) && !RESERVED_KEYS.includes(lowercaseQuery);
  if (lowercaseQuery !== "" && !fieldAlreadyExists && isValidNewKey) {
    matchingItems.push({ kind: "add-field", key: query });
  }
  return matchingItems;
}

function itemKey(item: SuggestItem) {
  if (item.kind === "field" || item.kind === "add-field") {
    return item.key;
  }
  return "";
}

function suggestItemKey(item: SuggestItem) {
  if (item.kind === "entity") {
    return `entity-${item.entity.id}`;
  }
  if (item.kind === "create-entity") {
    return "create-entity";
  }
  if (item.kind === "field") {
    return `field-${item.key}`;
  }
  return "add-field";
}

/** A field's value as text: linked entities by name. */
function fieldPreview(field: Field, entities: EntitySummary[]) {
  if (field.value === "") {
    return "";
  }
  if (field.kind !== "entity") {
    return field.value;
  }
  const linkedNames = linkIds(field).map((linkedId) => {
    const linkedEntity = entities.find((entity) => entity.id === linkedId);
    return linkedEntity?.name ?? "?";
  });
  return linkedNames.join(", ");
}

function FieldOwnerHeading({ owner }: { owner: EntitySummary | undefined }) {
  if (!owner) {
    return null;
  }
  return (
    <div className="flex items-center gap-1.5 border-b px-3 py-2 text-xs font-medium text-muted-foreground">
      <TypeMark typeKey={owner.type} />
      {owner.name}
    </div>
  );
}

function TypeMark({ typeKey }: { typeKey: string }) {
  const typeDefinition = useTypeDefinition(typeKey);
  const colorClasses = typeColorClasses(typeDefinition.color);
  return (
    <TypeIcon icon={typeDefinition.icon} className={cn("size-3.5 shrink-0", colorClasses.text)} />
  );
}

type SuggestRowProps = {
  item: SuggestItem;
  isHighlighted: boolean;
  ownerName: string;
  onHighlight: () => void;
  onChoose: () => void;
};

function SuggestRow({ item, isHighlighted, ownerName, onHighlight, onChoose }: SuggestRowProps) {
  const highlightClass = isHighlighted ? "bg-muted" : "";
  return (
    <li
      role="option"
      aria-selected={isHighlighted}
      className={cn(
        "flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-sm",
        highlightClass,
      )}
      onMouseEnter={onHighlight}
      onClick={onChoose}
    >
      <SuggestRowContent item={item} ownerName={ownerName} />
    </li>
  );
}

function SuggestRowContent({ item, ownerName }: { item: SuggestItem; ownerName: string }) {
  if (item.kind === "entity") {
    return (
      <>
        <TypeMark typeKey={item.entity.type} />
        <span className="min-w-0 flex-1 truncate">{item.entity.name}</span>
        <span className="truncate text-xs text-muted-foreground">
          @{handleFor(item.entity.name)}
        </span>
      </>
    );
  }
  if (item.kind === "create-entity") {
    return <span className="text-muted-foreground">+ Create “{item.name}”…</span>;
  }
  if (item.kind === "add-field") {
    return (
      <span className="truncate text-muted-foreground">
        + Add field “{item.key}” to {ownerName}
      </span>
    );
  }
  return (
    <>
      <span className="font-medium">.{item.key}</span>
      <FieldPreview preview={item.preview} isEmpty={item.isEmpty} />
    </>
  );
}

function FieldPreview({ preview, isEmpty }: { preview: string; isEmpty: boolean }) {
  if (isEmpty) {
    return <span className="ml-auto text-xs text-muted-foreground italic">empty</span>;
  }
  return <span className="ml-auto truncate text-xs text-muted-foreground">{preview}</span>;
}

/** The keys (or taps) that work, at the bottom of the list. */
function SuggestHint({ mode }: { mode: SuggestState["mode"] }) {
  return (
    <div className="border-t px-3 py-2 text-xs text-muted-foreground">
      <SuggestHintText mode={mode} />
    </div>
  );
}

function SuggestHintText({ mode }: { mode: SuggestState["mode"] }) {
  // Phone keyboards have no Tab or Enter-to-pick: tap, then "." right after a chip for its fields.
  if (isTouchDevice()) {
    if (mode === "entity") {
      return <>Tap to insert, then type . for a field</>;
    }
    return <>Tap a field to insert its value</>;
  }
  if (mode === "entity") {
    return <>Enter inserts a chip · Tab then . for fields</>;
  }
  return <>Enter inserts · Esc dismisses</>;
}
