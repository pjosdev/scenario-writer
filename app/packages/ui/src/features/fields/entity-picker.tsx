import type { EntitySummary } from "@workspace/shared/api-types";
import { STORY, type EntityTypeKey } from "@workspace/shared/model";
import { cn } from "@workspace/ui/lib/utils";
import { XIcon } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import { EntityChip } from "../entities/entity-chip.tsx";
import { useCreateEntity, useProjectEntities } from "../entities/use-project-entities.ts";
import { useTypeDefinitions } from "../projects/use-projects.ts";
import { fallbackTypeDefinition } from "../types/type-definitions.ts";
import { typeColorClasses } from "../types/type-styles.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";

/** How many matching entities the menu lists at most. */
const MAX_MATCHES = 8;

type EntityPickerProps = {
  /** The linked entity's id, or "" when nothing is linked. */
  value: string;
  /** Only offer entities of this type (and create new ones as this type). */
  linkTypeKey?: EntityTypeKey;
  /** The entity the field belongs to: it can't link to itself. */
  excludedEntityId?: string;
  /** Already linked (multi-link fields), so not offered again. */
  excludedEntityIds?: string[];
  placeholder?: string;
  onChange: (entityId: string) => void;
  /**
   * Editing a type's starting fields: pick which type the field links to, instead of an entity.
   * When given, the picker is a type select.
   */
  onLinkTypeChange?: (typeKey: EntityTypeKey | undefined) => void;
};

/** The value of a link field: pick an existing entity, or create a draft one by typing its name. */
export function EntityPicker({
  value,
  linkTypeKey,
  excludedEntityId,
  excludedEntityIds = [],
  placeholder,
  onChange,
  onLinkTypeChange,
}: EntityPickerProps) {
  if (onLinkTypeChange) {
    return <LinkTypeSelect linkTypeKey={linkTypeKey} onLinkTypeChange={onLinkTypeChange} />;
  }
  if (value !== "") {
    return <LinkedEntity entityId={value} linkTypeKey={linkTypeKey} onClear={() => onChange("")} />;
  }
  return (
    <EntitySearch
      linkTypeKey={linkTypeKey}
      excludedEntityId={excludedEntityId}
      excludedEntityIds={excludedEntityIds}
      placeholder={placeholder}
      onPick={onChange}
    />
  );
}

/** The project's own types (stories can't be linked to). */
function useLinkableTypeDefinitions() {
  const projectId = useWorkspaceProjectId();
  const typeDefinitions = useTypeDefinitions(projectId);
  return typeDefinitions.filter((typeDefinition) => typeDefinition.key !== STORY);
}

function LinkTypeSelect({
  linkTypeKey,
  onLinkTypeChange,
}: {
  linkTypeKey: EntityTypeKey | undefined;
  onLinkTypeChange: (typeKey: EntityTypeKey | undefined) => void;
}) {
  const linkableTypes = useLinkableTypeDefinitions();

  function handleChange(selectedTypeKey: string) {
    if (selectedTypeKey === "") {
      onLinkTypeChange(undefined);
    } else {
      onLinkTypeChange(selectedTypeKey);
    }
  }

  return (
    <select
      className="h-8 w-full rounded-lg border bg-background px-2 text-sm text-foreground"
      aria-label="Links to type"
      value={linkTypeKey ?? ""}
      onChange={(event) => handleChange(event.target.value)}
    >
      <option value="">Links to anything</option>
      {linkableTypes.map((typeDefinition) => (
        <option key={typeDefinition.key} value={typeDefinition.key}>
          Links to a {typeDefinition.label.toLowerCase()}
        </option>
      ))}
    </select>
  );
}

/** The linked entity's chip (red if it was deleted) and a button to clear it. */
function LinkedEntity({
  entityId,
  linkTypeKey,
  onClear,
}: {
  entityId: string;
  linkTypeKey: EntityTypeKey | undefined;
  onClear: () => void;
}) {
  const projectId = useWorkspaceProjectId();
  const entitiesQuery = useProjectEntities(projectId);
  const entities = entitiesQuery.data ?? [];
  const linkedEntity = entities.find((entity) => entity.id === entityId);
  const isBroken = entitiesQuery.isSuccess && !linkedEntity;

  let clearLabel = "Clear";
  if (isBroken) {
    clearLabel = "Clear broken link";
  }

  return (
    <span className="inline-flex items-center gap-1">
      <EntityChip
        entityId={entityId}
        fallbackName={linkedEntity?.name ?? ""}
        fallbackType={linkedEntity?.type ?? linkTypeKey ?? ""}
      />
      <ClearButton label={clearLabel} onClear={onClear} />
    </span>
  );
}

export function ClearButton({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={label}
      title={label}
      onClick={onClear}
    >
      <XIcon className="size-3" />
    </button>
  );
}

type EntitySearchProps = {
  linkTypeKey: EntityTypeKey | undefined;
  excludedEntityId: string | undefined;
  excludedEntityIds: string[];
  placeholder: string | undefined;
  onPick: (entityId: string) => void;
};

function EntitySearch({
  linkTypeKey,
  excludedEntityId,
  excludedEntityIds,
  placeholder,
  onPick,
}: EntitySearchProps) {
  const projectId = useWorkspaceProjectId();
  const entitiesQuery = useProjectEntities(projectId);
  const linkableTypes = useLinkableTypeDefinitions();
  const createEntity = useCreateEntity();
  const [searchText, setSearchText] = useState("");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const matchingEntities = findMatchingEntities({
    entities: entitiesQuery.data ?? [],
    searchText,
    linkTypeKey,
    excludedEntityId,
    excludedEntityIds,
  });

  const typeKeyForNewEntity = linkTypeKey ?? linkableTypes[0]?.key;
  const trimmedSearchText = searchText.trim();
  const canCreateEntity = trimmedSearchText !== "" && typeKeyForNewEntity !== undefined;
  let menuItemCount = matchingEntities.length;
  if (canCreateEntity) {
    menuItemCount = menuItemCount + 1;
  }

  async function createDraftEntity() {
    if (typeKeyForNewEntity === undefined) {
      return;
    }
    // The id is chosen here so the field can point at it the moment the row exists.
    const newEntityId = crypto.randomUUID();
    await createEntity.mutateAsync({
      id: newEntityId,
      projectId,
      type: typeKeyForNewEntity,
      name: trimmedSearchText,
      status: "draft",
    });
    setSearchText("");
    onPick(newEntityId);
  }

  function chooseMenuItem(itemIndex: number) {
    const pickedEntity = matchingEntities[itemIndex];
    if (pickedEntity) {
      setSearchText("");
      onPick(pickedEntity.id);
      return;
    }
    if (canCreateEntity) {
      void createDraftEntity();
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!isMenuOpen || menuItemCount === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      setHighlightedIndex((highlightedIndex + 1) % menuItemCount);
    } else if (event.key === "ArrowUp") {
      setHighlightedIndex((highlightedIndex - 1 + menuItemCount) % menuItemCount);
    } else if (event.key === "Enter") {
      chooseMenuItem(highlightedIndex);
    } else if (event.key === "Escape") {
      setIsMenuOpen(false);
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  function handleSearchTextChange(newSearchText: string) {
    setSearchText(newSearchText);
    setIsMenuOpen(true);
    setHighlightedIndex(0);
  }

  // Let a click on the menu land before it closes.
  function closeMenuSoon() {
    setTimeout(() => setIsMenuOpen(false), 120);
  }

  const shouldShowMenu = isMenuOpen && menuItemCount > 0;

  return (
    <span className="relative block w-full">
      <input
        className="h-8 w-full rounded-lg bg-transparent px-2 text-sm text-foreground placeholder:text-muted-foreground hover:bg-muted focus:bg-background focus:outline-1 focus:outline-border"
        placeholder={searchPlaceholder(placeholder, linkTypeKey, linkableTypes)}
        value={searchText}
        onChange={(event) => handleSearchTextChange(event.target.value)}
        onFocus={() => setIsMenuOpen(true)}
        onBlur={closeMenuSoon}
        onKeyDown={handleKeyDown}
      />
      <PickerMenu
        isShown={shouldShowMenu}
        matchingEntities={matchingEntities}
        highlightedIndex={highlightedIndex}
        createLabel={createMenuLabel(
          canCreateEntity,
          typeKeyForNewEntity,
          linkableTypes,
          trimmedSearchText,
        )}
        onHighlight={setHighlightedIndex}
        onChoose={chooseMenuItem}
      />
    </span>
  );
}

type MatchInput = {
  entities: EntitySummary[];
  searchText: string;
  linkTypeKey: EntityTypeKey | undefined;
  excludedEntityId: string | undefined;
  excludedEntityIds: string[];
};

/** Entities that could be linked here and whose names contain the search text. */
function findMatchingEntities(input: MatchInput) {
  const lowercaseSearchText = input.searchText.trim().toLowerCase();
  const linkableEntities = input.entities.filter((entity) => {
    if (entity.type === STORY) {
      return false;
    }
    if (entity.id === input.excludedEntityId) {
      return false;
    }
    if (input.excludedEntityIds.includes(entity.id)) {
      return false;
    }
    if (input.linkTypeKey !== undefined && entity.type !== input.linkTypeKey) {
      return false;
    }
    return true;
  });
  const matchingEntities = linkableEntities.filter((entity) => {
    if (lowercaseSearchText === "") {
      return true;
    }
    return entity.name.toLowerCase().includes(lowercaseSearchText);
  });
  return matchingEntities.slice(0, MAX_MATCHES);
}

function typeLabelFor(
  typeKey: EntityTypeKey,
  linkableTypes: ReturnType<typeof useLinkableTypeDefinitions>,
) {
  const typeDefinition = linkableTypes.find((candidate) => candidate.key === typeKey);
  const knownOrFallback = typeDefinition ?? fallbackTypeDefinition(typeKey);
  return knownOrFallback.label.toLowerCase();
}

function searchPlaceholder(
  placeholder: string | undefined,
  linkTypeKey: EntityTypeKey | undefined,
  linkableTypes: ReturnType<typeof useLinkableTypeDefinitions>,
) {
  if (placeholder) {
    return placeholder;
  }
  if (linkTypeKey !== undefined) {
    return `Link a ${typeLabelFor(linkTypeKey, linkableTypes)}…`;
  }
  return "Link an entity…";
}

/** The menu's last row: create a new entity with the typed name, or nothing. */
function createMenuLabel(
  canCreateEntity: boolean,
  typeKeyForNewEntity: EntityTypeKey | undefined,
  linkableTypes: ReturnType<typeof useLinkableTypeDefinitions>,
  trimmedSearchText: string,
) {
  if (!canCreateEntity || typeKeyForNewEntity === undefined) {
    return null;
  }
  return `+ Create ${typeLabelFor(typeKeyForNewEntity, linkableTypes)} “${trimmedSearchText}”`;
}

type PickerMenuProps = {
  isShown: boolean;
  matchingEntities: EntitySummary[];
  highlightedIndex: number;
  createLabel: string | null;
  onHighlight: (itemIndex: number) => void;
  onChoose: (itemIndex: number) => void;
};

function PickerMenu({
  isShown,
  matchingEntities,
  highlightedIndex,
  createLabel,
  onHighlight,
  onChoose,
}: PickerMenuProps) {
  if (!isShown) {
    return null;
  }
  const createItemIndex = matchingEntities.length;

  return (
    <ul
      className="absolute top-full left-0 z-50 mt-1 flex w-full min-w-48 flex-col gap-0.5 rounded-xl border bg-popover p-1.5 shadow-lg"
      onMouseDown={(event) => event.preventDefault()}
    >
      {matchingEntities.map((entity, itemIndex) => (
        <PickerMenuEntity
          key={entity.id}
          entity={entity}
          isHighlighted={itemIndex === highlightedIndex}
          onHighlight={() => onHighlight(itemIndex)}
          onChoose={() => onChoose(itemIndex)}
        />
      ))}
      <PickerMenuCreate
        label={createLabel}
        isHighlighted={highlightedIndex === createItemIndex}
        onHighlight={() => onHighlight(createItemIndex)}
        onChoose={() => onChoose(createItemIndex)}
      />
    </ul>
  );
}

type PickerMenuRowProps = {
  isHighlighted: boolean;
  onHighlight: () => void;
  onChoose: () => void;
};

const MENU_ROW_CLASS = "flex h-8 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-sm";

function PickerMenuEntity({
  entity,
  isHighlighted,
  onHighlight,
  onChoose,
}: PickerMenuRowProps & { entity: EntitySummary }) {
  const linkableTypes = useLinkableTypeDefinitions();
  const typeDefinition =
    linkableTypes.find((candidate) => candidate.key === entity.type) ??
    fallbackTypeDefinition(entity.type);
  const colorClasses = typeColorClasses(typeDefinition.color);

  return (
    <li
      className={cn(MENU_ROW_CLASS, "text-foreground", isHighlighted ? "bg-muted" : "")}
      onMouseEnter={onHighlight}
      onClick={onChoose}
    >
      <span className={cn("size-2 shrink-0 rounded-full", colorClasses.dot)} />
      <span className="truncate">{entity.name}</span>
    </li>
  );
}

function PickerMenuCreate({
  label,
  isHighlighted,
  onHighlight,
  onChoose,
}: PickerMenuRowProps & { label: string | null }) {
  if (label === null) {
    return null;
  }
  return (
    <li
      className={cn(MENU_ROW_CLASS, "text-muted-foreground", isHighlighted ? "bg-muted" : "")}
      onMouseEnter={onHighlight}
      onClick={onChoose}
    >
      <span className="truncate">{label}</span>
    </li>
  );
}
