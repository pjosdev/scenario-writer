import type { EntitySummary } from "@workspace/shared/api-types";
import {
  STORY,
  sanitizeFields,
  startingFieldsFor,
  type EntityTypeDefinition,
  type EntityTypeKey,
  type Field,
} from "@workspace/shared/model";
import { Button } from "@workspace/ui/components/ui/button";
import { Input } from "@workspace/ui/components/ui/input";
import { cn } from "@workspace/ui/lib/utils";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { useCreateEntity, useProjectEntities } from "../entities/use-project-entities.ts";
import { FieldsTable } from "../fields/fields-table.tsx";
import { useProject } from "../projects/use-projects.ts";
import { fallbackTypeDefinition } from "../types/type-definitions.ts";
import { TypeIcon } from "../types/type-icon.tsx";
import { typeColorClasses } from "../types/type-styles.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import type { CaptureIntent } from "./extensions/entity-shortcuts.ts";
import type { CaretCoordinates } from "./extensions/inline-suggest.ts";

/** What the popover hands back: the entity to put a chip for, and how. */
export type CapturedEntity = {
  entity: Pick<EntitySummary, "id" | "type" | "name">;
  relation: string | null;
  /** Open the entity straight after inserting its chip. */
  shouldOpen: boolean;
  /** For a new entity: resolves once the server has it (a chip is saved only after that). */
  whenCreated?: Promise<EntitySummary>;
};

type CapturePopoverProps = {
  intent: CaptureIntent;
  anchor: CaretCoordinates;
  /** Prefills the name (new) or the search (search): the selected text, usually. */
  initialText: string;
  onCancel: () => void;
  onCapture: (capturedEntity: CapturedEntity) => void;
  /** Relinking a broken chip: also offer to just remove it. */
  onRemoveBrokenChip?: () => void;
};

type PopoverTab = "new" | "search";

const MAX_SEARCH_RESULTS = 12;
/** Keeps the popover this far from the edges of the window. */
const WINDOW_MARGIN = 12;
const GAP_FROM_CARET = 8;

/**
 * Create an entity (name, fields, notes) or find an existing one, and put a chip for it at the
 * caret. Opened by Ctrl+Alt shortcuts, "Create …" in the @ list, broken chips and the phone bar.
 */
export function CapturePopover({
  intent,
  anchor,
  initialText,
  onCancel,
  onCapture,
  onRemoveBrokenChip,
}: CapturePopoverProps) {
  const [activeTab, setActiveTab] = useState<PopoverTab>(intent.mode);
  const [nameForNewEntity, setNameForNewEntity] = useState(initialText);
  const [relation, setRelation] = useState("");
  const [position, setPosition] = useState({
    left: anchor.left,
    top: anchor.bottom + GAP_FROM_CARET,
  });
  const popoverElement = useRef<HTMLDivElement>(null);

  // Keep the popover on screen: above the caret if there's no room below.
  useLayoutEffect(() => {
    const element = popoverElement.current;
    if (!element) {
      return;
    }
    const { width, height } = element.getBoundingClientRect();
    const rightmostLeft = window.innerWidth - width - WINDOW_MARGIN;
    const left = Math.max(WINDOW_MARGIN, Math.min(anchor.left, rightmostLeft));
    const topBelowCaret = anchor.bottom + GAP_FROM_CARET;
    const fitsBelow = topBelowCaret + height <= window.innerHeight - WINDOW_MARGIN;
    let top = topBelowCaret;
    if (!fitsBelow) {
      top = Math.max(WINDOW_MARGIN, anchor.top - height - GAP_FROM_CARET);
    }
    setPosition({ left, top });
  }, [anchor, activeTab]);

  // A click anywhere outside closes it.
  useEffect(() => {
    function closeOnOutsideClick(event: MouseEvent) {
      const element = popoverElement.current;
      if (element && !element.contains(event.target as Node)) {
        onCancel();
      }
    }
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [onCancel]);

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    }
  }

  function switchToNewWithName(name: string) {
    setNameForNewEntity(name);
    setActiveTab("new");
  }

  const trimmedRelation = relation.trim();
  const relationOrNull = trimmedRelation === "" ? null : trimmedRelation;
  const isRelinkingBrokenChip = intent.mode === "search" && intent.isRelinkingBrokenChip === true;
  const initialType = intent.mode === "new" ? intent.type : undefined;

  return (
    <div
      ref={popoverElement}
      role="dialog"
      aria-label="Link an entity"
      className="fixed z-50 flex w-96 max-w-[calc(100vw-1.5rem)] flex-col gap-3 rounded-xl border bg-popover p-3 text-popover-foreground shadow-lg"
      // oxlint-disable-next-line react/forbid-dom-props -- positioned at the caret, which only JS knows
      style={{ left: position.left, top: position.top }}
      onKeyDown={closeOnEscape}
    >
      <PopoverTabs activeTab={activeTab} onTabChange={setActiveTab} />
      <PopoverBody
        activeTab={activeTab}
        initialType={initialType}
        nameForNewEntity={nameForNewEntity}
        onNameForNewEntityChange={setNameForNewEntity}
        initialSearch={initialText}
        isRelinkingBrokenChip={isRelinkingBrokenChip}
        relation={relationOrNull}
        onCapture={onCapture}
        onStartNewEntity={switchToNewWithName}
        onRemoveBrokenChip={onRemoveBrokenChip}
      />
      <RelationField relation={relation} onRelationChange={setRelation} />
    </div>
  );
}

type PopoverBodyProps = {
  activeTab: PopoverTab;
  initialType: EntityTypeKey | undefined;
  nameForNewEntity: string;
  onNameForNewEntityChange: (name: string) => void;
  initialSearch: string;
  isRelinkingBrokenChip: boolean;
  relation: string | null;
  onCapture: (capturedEntity: CapturedEntity) => void;
  onStartNewEntity: (name: string) => void;
  onRemoveBrokenChip: (() => void) | undefined;
};

function PopoverBody(props: PopoverBodyProps) {
  if (props.activeTab === "new") {
    return (
      <NewEntityForm
        initialType={props.initialType}
        name={props.nameForNewEntity}
        onNameChange={props.onNameForNewEntityChange}
        relation={props.relation}
        onCapture={props.onCapture}
      />
    );
  }
  return (
    <SearchExisting
      initialSearch={props.initialSearch}
      isRelinkingBrokenChip={props.isRelinkingBrokenChip}
      relation={props.relation}
      onCapture={props.onCapture}
      onStartNewEntity={props.onStartNewEntity}
      onRemoveBrokenChip={props.onRemoveBrokenChip}
    />
  );
}

function PopoverTabs({
  activeTab,
  onTabChange,
}: {
  activeTab: PopoverTab;
  onTabChange: (tab: PopoverTab) => void;
}) {
  return (
    <div role="tablist" className="flex gap-1 rounded-lg bg-muted p-0.5">
      <PopoverTabButton isActive={activeTab === "new"} onClick={() => onTabChange("new")}>
        New
      </PopoverTabButton>
      <PopoverTabButton isActive={activeTab === "search"} onClick={() => onTabChange("search")}>
        Search
      </PopoverTabButton>
    </div>
  );
}

function PopoverTabButton({
  isActive,
  onClick,
  children,
}: {
  isActive: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const stateClass = isActive
    ? "bg-background text-foreground shadow-sm"
    : "text-muted-foreground hover:text-foreground";
  return (
    <button
      type="button"
      role="tab"
      aria-selected={isActive}
      className={cn("h-7 flex-1 rounded-md text-xs font-medium", stateClass)}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

type NewEntityFormProps = {
  initialType: EntityTypeKey | undefined;
  name: string;
  onNameChange: (name: string) => void;
  relation: string | null;
  onCapture: (capturedEntity: CapturedEntity) => void;
};

function NewEntityForm({
  initialType,
  name,
  onNameChange,
  relation,
  onCapture,
}: NewEntityFormProps) {
  const projectId = useWorkspaceProjectId();
  const { project } = useProject(projectId);
  const createEntity = useCreateEntity();
  const projectTypes = project?.types ?? [];

  const startingTypeKey = initialType ?? projectTypes[0]?.key ?? "";
  const [selectedTypeKey, setSelectedTypeKey] = useState(startingTypeKey);
  const selectedType =
    projectTypes.find((typeDefinition) => typeDefinition.key === selectedTypeKey) ??
    fallbackTypeDefinition(selectedTypeKey);
  const [fields, setFields] = useState<Field[]>(() => startingFieldsFor(selectedType));
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameInput.current?.focus();
  }, []);

  function selectType(typeDefinition: EntityTypeDefinition) {
    setSelectedTypeKey(typeDefinition.key);
    setFields((currentFields) => fieldsForNewType(currentFields, typeDefinition));
  }

  /** The id is chosen here, so the chip goes in straight away and you can keep typing. */
  async function createAndCapture(shouldOpen: boolean) {
    const trimmedName = name.trim();
    const typeExists = projectTypes.some(
      (typeDefinition) => typeDefinition.key === selectedTypeKey,
    );
    if (trimmedName === "" || isSaving || !typeExists) {
      return;
    }
    setIsSaving(true);
    const newEntityId = crypto.randomUUID();
    const whenCreated = createEntity.mutateAsync({
      id: newEntityId,
      projectId,
      type: selectedTypeKey,
      name: trimmedName,
      fields: sanitizeFields(fields),
      body: notesAsDocument(notes),
      status: "draft",
    });
    if (shouldOpen) {
      // Opening needs the entity to exist on the server first.
      await whenCreated;
    }
    onCapture({
      entity: { id: newEntityId, type: selectedTypeKey, name: trimmedName },
      relation,
      shouldOpen,
      whenCreated,
    });
  }

  // Enter in the name saves (quick capture). Ctrl+Enter saves from anywhere; add Shift to open it.
  function saveOnEnter(event: KeyboardEvent) {
    if (event.key !== "Enter") {
      return;
    }
    const isInNameInput = event.target === nameInput.current;
    const isControlEnter = event.ctrlKey || event.metaKey;
    if (!isInNameInput && !isControlEnter) {
      return;
    }
    event.preventDefault();
    void createAndCapture(event.shiftKey);
  }

  const canSave = name.trim() !== "" && !isSaving;

  return (
    <div className="flex flex-col gap-3" onKeyDown={saveOnEnter}>
      <TypePicker
        projectTypes={projectTypes}
        selectedTypeKey={selectedTypeKey}
        onSelectType={selectType}
      />
      <Input
        ref={nameInput}
        aria-label="Name"
        placeholder={`${selectedType.label} name`}
        value={name}
        onChange={(event) => onNameChange(event.target.value)}
      />
      <FieldsTable typeKey={selectedTypeKey} fields={fields} onChange={setFields} isCompact />
      <textarea
        className="min-h-16 rounded-lg border bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        aria-label="Notes"
        placeholder="Notes (optional)"
        rows={3}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-xs text-muted-foreground">Enter in the name saves</span>
        <Button variant="outline" disabled={!canSave} onClick={() => void createAndCapture(true)}>
          Save and open
        </Button>
        <Button disabled={!canSave} onClick={() => void createAndCapture(false)}>
          Save
        </Button>
      </div>
    </div>
  );
}

/** Switching type brings in that type's starting fields, keeping anything already filled in. */
function fieldsForNewType(currentFields: Field[], typeDefinition: EntityTypeDefinition) {
  const filledFields = currentFields.filter((field) => field.key !== "" && field.value !== "");
  const startingFields = startingFieldsFor(typeDefinition).filter((startingField) => {
    const isAlreadyFilled = filledFields.some((field) => field.key === startingField.key);
    return !isAlreadyFilled;
  });
  return [...filledFields, ...startingFields];
}

/** Each line of the notes as a paragraph of a TipTap document. */
function notesAsDocument(notes: string) {
  const paragraphs = notes.split("\n").map((line) => {
    if (line.trim() === "") {
      return { type: "paragraph" };
    }
    return { type: "paragraph", content: [{ type: "text", text: line }] };
  });
  return { type: "doc", content: paragraphs };
}

function TypePicker({
  projectTypes,
  selectedTypeKey,
  onSelectType,
}: {
  projectTypes: EntityTypeDefinition[];
  selectedTypeKey: EntityTypeKey;
  onSelectType: (typeDefinition: EntityTypeDefinition) => void;
}) {
  if (projectTypes.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        This project has no entity types. Add one from the sidebar.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {projectTypes.map((typeDefinition) => (
        <TypePill
          key={typeDefinition.key}
          typeDefinition={typeDefinition}
          isSelected={typeDefinition.key === selectedTypeKey}
          onSelect={() => onSelectType(typeDefinition)}
        />
      ))}
    </div>
  );
}

function TypePill({
  typeDefinition,
  isSelected,
  onSelect,
}: {
  typeDefinition: EntityTypeDefinition;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const colorClasses = typeColorClasses(typeDefinition.color);
  const selectionClass = isSelected
    ? colorClasses.chip
    : "text-muted-foreground hover:bg-muted hover:text-foreground";
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      className={cn(
        "flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium",
        selectionClass,
      )}
      onClick={onSelect}
    >
      <TypeIcon icon={typeDefinition.icon} className="size-3" />
      {typeDefinition.label}
    </button>
  );
}

type SearchExistingProps = {
  initialSearch: string;
  isRelinkingBrokenChip: boolean;
  relation: string | null;
  onCapture: (capturedEntity: CapturedEntity) => void;
  onStartNewEntity: (name: string) => void;
  onRemoveBrokenChip: (() => void) | undefined;
};

function SearchExisting({
  initialSearch,
  isRelinkingBrokenChip,
  relation,
  onCapture,
  onStartNewEntity,
  onRemoveBrokenChip,
}: SearchExistingProps) {
  const projectId = useWorkspaceProjectId();
  const entitiesQuery = useProjectEntities(projectId);
  const [searchText, setSearchText] = useState(initialSearch);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchInput.current?.focus();
  }, []);

  const results = searchEntities(entitiesQuery.data ?? [], searchText);
  // The row after the results is "Create …".
  const createRowIndex = results.length;

  function captureExisting(entity: EntitySummary) {
    onCapture({ entity, relation, shouldOpen: false });
  }

  function handleSearchKeys(event: KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((index) => Math.min(index + 1, createRowIndex));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((index) => Math.max(index - 1, 0));
      return;
    }
    if (event.key !== "Enter") {
      return;
    }
    event.preventDefault();
    const highlightedEntity = results[highlightedIndex];
    if (highlightedEntity) {
      captureExisting(highlightedEntity);
    } else {
      onStartNewEntity(searchText.trim());
    }
  }

  const trimmedSearch = searchText.trim();
  const createLabel = trimmedSearch === "" ? "+ Create new…" : `+ Create “${trimmedSearch}”…`;
  const placeholder = isRelinkingBrokenChip ? "Link to something else…" : "Find anything…";

  return (
    <div className="flex flex-col gap-2">
      <Input
        ref={searchInput}
        aria-label="Search"
        placeholder={placeholder}
        value={searchText}
        onChange={(event) => {
          setSearchText(event.target.value);
          setHighlightedIndex(0);
        }}
        onKeyDown={handleSearchKeys}
      />
      <ul role="listbox" className="flex max-h-72 flex-col overflow-y-auto">
        {results.map((entity, index) => (
          <SearchResultRow
            key={entity.id}
            entity={entity}
            isHighlighted={index === highlightedIndex}
            onHighlight={() => setHighlightedIndex(index)}
            onChoose={() => captureExisting(entity)}
          />
        ))}
        <SearchActionRow
          label={createLabel}
          isHighlighted={highlightedIndex === createRowIndex}
          onHighlight={() => setHighlightedIndex(createRowIndex)}
          onChoose={() => onStartNewEntity(trimmedSearch)}
        />
        <RemoveBrokenChipRow onRemoveBrokenChip={onRemoveBrokenChip} />
      </ul>
    </div>
  );
}

/** Names containing the search, most recently edited first. Stories only show up when searching. */
function searchEntities(entities: EntitySummary[], searchText: string) {
  const lowercaseSearch = searchText.trim().toLowerCase();
  const matchingEntities = entities.filter((entity) => {
    if (lowercaseSearch === "") {
      return entity.type !== STORY;
    }
    return entity.name.toLowerCase().includes(lowercaseSearch);
  });
  const mostRecentFirst = matchingEntities.toSorted((first, second) =>
    second.updatedAt.localeCompare(first.updatedAt),
  );
  return mostRecentFirst.slice(0, MAX_SEARCH_RESULTS);
}

function SearchResultRow({
  entity,
  isHighlighted,
  onHighlight,
  onChoose,
}: {
  entity: EntitySummary;
  isHighlighted: boolean;
  onHighlight: () => void;
  onChoose: () => void;
}) {
  const highlightClass = isHighlighted ? "bg-muted" : "";
  return (
    <li
      role="option"
      aria-selected={isHighlighted}
      className={cn(
        "flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-sm",
        highlightClass,
      )}
      onMouseEnter={onHighlight}
      onClick={onChoose}
    >
      <SearchResultIcon typeKey={entity.type} />
      <span className="min-w-0 flex-1 truncate">{entity.name}</span>
      <SearchResultDraftBadge isDraft={entity.status === "draft"} />
    </li>
  );
}

function SearchResultIcon({ typeKey }: { typeKey: EntityTypeKey }) {
  const projectId = useWorkspaceProjectId();
  const { project } = useProject(projectId);
  const projectTypes = project?.types ?? [];
  const typeDefinition =
    projectTypes.find((candidate) => candidate.key === typeKey) ?? fallbackTypeDefinition(typeKey);
  const colorClasses = typeColorClasses(typeDefinition.color);
  return <TypeIcon icon={typeDefinition.icon} className={cn("size-3.5", colorClasses.text)} />;
}

function SearchResultDraftBadge({ isDraft }: { isDraft: boolean }) {
  if (!isDraft) {
    return null;
  }
  return (
    <span className="rounded-full bg-sidebar-accent px-1.5 py-0.5 text-xs leading-none font-medium text-muted-foreground">
      Draft
    </span>
  );
}

function SearchActionRow({
  label,
  isHighlighted,
  onHighlight,
  onChoose,
}: {
  label: string;
  isHighlighted: boolean;
  onHighlight: () => void;
  onChoose: () => void;
}) {
  const highlightClass = isHighlighted ? "bg-muted" : "";
  return (
    <li
      role="option"
      aria-selected={isHighlighted}
      className={cn(
        "flex h-8 shrink-0 cursor-pointer items-center rounded-lg px-2.5 text-sm text-muted-foreground",
        highlightClass,
      )}
      onMouseEnter={onHighlight}
      onClick={onChoose}
    >
      {label}
    </li>
  );
}

function RemoveBrokenChipRow({
  onRemoveBrokenChip,
}: {
  onRemoveBrokenChip: (() => void) | undefined;
}) {
  if (!onRemoveBrokenChip) {
    return null;
  }
  return (
    <li
      role="option"
      aria-selected={false}
      className="flex h-8 shrink-0 cursor-pointer items-center rounded-lg px-2.5 text-sm text-destructive hover:bg-muted"
      onClick={onRemoveBrokenChip}
    >
      Remove the broken link
    </li>
  );
}

function RelationField({
  relation,
  onRelationChange,
}: {
  relation: string;
  onRelationChange: (relation: string) => void;
}) {
  return (
    <label className="flex items-center gap-2 border-t pt-3 text-xs font-medium text-muted-foreground">
      Relation
      <Input
        className="h-7 flex-1 text-sm"
        placeholder="optional, e.g. mom"
        value={relation}
        onChange={(event) => onRelationChange(event.target.value)}
      />
    </label>
  );
}
