import {
  TYPE_COLORS,
  TYPE_ICONS,
  type EntityTypeDefinition,
  type Field,
  type TypeColor,
  type TypeIconName,
} from "@workspace/shared/model";
import { Button } from "@workspace/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog";
import { Input } from "@workspace/ui/components/ui/input";
import { cn } from "@workspace/ui/lib/utils";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";

import type { TypeChanges } from "../api/api-client.ts";
import { useProjectEntities } from "../entities/use-project-entities.ts";
import { FieldsTable } from "../fields/fields-table.tsx";
import { useProject } from "../projects/use-projects.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import { TypeIcon } from "./type-icon.tsx";
import { typeColorClasses } from "./type-styles.ts";
import {
  useCreateType,
  useDeleteType,
  useReorderTypes,
  useUpdateType,
} from "./use-type-mutations.ts";

export type TypesDialogMode = "edit" | "add";

/** How long the starting fields have to stop changing before they're saved. */
const FIELDS_SAVE_DELAY_MILLISECONDS = 600;
const MAX_TYPE_NAME_LENGTH = 40;

/**
 * The project's entity types: name, plural, colour, icon, starting fields and order. Anyone in the
 * project can change them. A type can only be deleted once nothing uses it.
 */
export function TypesDialog({
  mode,
  onClose,
}: {
  mode: TypesDialogMode | null;
  onClose: () => void;
}) {
  const newTypeInputRef = useRef<HTMLInputElement>(null);
  const isOpen = mode !== null;
  const shouldFocusNewTypeInput = mode === "add";

  function closeWhenDismissed(isNowOpen: boolean) {
    if (!isNowOpen) {
      onClose();
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={closeWhenDismissed}>
      <DialogContent
        className="max-h-5/6 overflow-y-auto sm:max-w-xl"
        initialFocus={shouldFocusNewTypeInput ? newTypeInputRef : undefined}
      >
        <DialogHeader>
          <DialogTitle>Entity types</DialogTitle>
          <DialogDescription>
            Types are the kinds of things you link to from your writing. Each gets its own sidebar
            section, colour, icon and starting fields. Stories are built in.
          </DialogDescription>
        </DialogHeader>
        <TypesList />
        <AddTypeForm newTypeInputRef={newTypeInputRef} />
      </DialogContent>
    </Dialog>
  );
}

function TypesList() {
  const projectId = useWorkspaceProjectId();
  const { project } = useProject(projectId);
  const entitiesQuery = useProjectEntities(projectId);
  const reorderTypes = useReorderTypes(projectId);
  const [expandedTypeKey, setExpandedTypeKey] = useState<string | null>(null);

  const types = project?.types ?? [];
  const entities = entitiesQuery.data ?? [];

  function countEntitiesOfType(typeKey: string) {
    const entitiesOfType = entities.filter((entity) => entity.type === typeKey);
    return entitiesOfType.length;
  }

  function toggleExpanded(typeKey: string) {
    if (expandedTypeKey === typeKey) {
      setExpandedTypeKey(null);
    } else {
      setExpandedTypeKey(typeKey);
    }
  }

  function moveType(typeIndex: number, direction: -1 | 1) {
    const otherIndex = typeIndex + direction;
    const isOutOfRange = otherIndex < 0 || otherIndex >= types.length;
    if (isOutOfRange) {
      return;
    }
    const typeKeysInOrder = types.map((typeDefinition) => typeDefinition.key);
    const movedKey = typeKeysInOrder[typeIndex];
    const swappedKey = typeKeysInOrder[otherIndex];
    if (movedKey === undefined || swappedKey === undefined) {
      return;
    }
    typeKeysInOrder[typeIndex] = swappedKey;
    typeKeysInOrder[otherIndex] = movedKey;
    reorderTypes.mutate(typeKeysInOrder);
  }

  return (
    <ul className="flex flex-col gap-2">
      {types.map((typeDefinition, typeIndex) => (
        <TypeRow
          key={typeDefinition.key}
          typeDefinition={typeDefinition}
          entityCount={countEntitiesOfType(typeDefinition.key)}
          isExpanded={expandedTypeKey === typeDefinition.key}
          isFirst={typeIndex === 0}
          isLast={typeIndex === types.length - 1}
          onToggleExpanded={() => toggleExpanded(typeDefinition.key)}
          onMoveUp={() => moveType(typeIndex, -1)}
          onMoveDown={() => moveType(typeIndex, 1)}
        />
      ))}
    </ul>
  );
}

/** A colour no other type uses yet (grey only when every colour is taken). */
function unusedColor(types: EntityTypeDefinition[]): TypeColor {
  const usedColors = new Set<string>(types.map((typeDefinition) => typeDefinition.color));
  const freeColor = TYPE_COLORS.find((color) => {
    if (color === "slate") {
      return false;
    }
    return !usedColors.has(color);
  });
  return freeColor ?? "slate";
}

function AddTypeForm({ newTypeInputRef }: { newTypeInputRef: RefObject<HTMLInputElement | null> }) {
  const projectId = useWorkspaceProjectId();
  const { project } = useProject(projectId);
  const createType = useCreateType(projectId);
  const [newTypeLabel, setNewTypeLabel] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const trimmedLabel = newTypeLabel.trim();

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (trimmedLabel === "") {
      return;
    }
    const color = unusedColor(project?.types ?? []);
    try {
      await createType.mutateAsync({ label: trimmedLabel, color });
      setNewTypeLabel("");
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(messageOf(error, "Couldn't add the type"));
    }
  }

  return (
    <form className="flex flex-col gap-2" onSubmit={(event) => void handleSubmit(event)}>
      <div className="flex gap-2">
        <Input
          ref={newTypeInputRef}
          placeholder="New type, e.g. Faction or Item"
          aria-label="New type name"
          maxLength={MAX_TYPE_NAME_LENGTH}
          value={newTypeLabel}
          onChange={(event) => setNewTypeLabel(event.target.value)}
        />
        <Button type="submit" disabled={trimmedLabel === "" || createType.isPending}>
          Add type
        </Button>
      </div>
      <ErrorMessage errorMessage={errorMessage} />
    </form>
  );
}

function messageOf(error: unknown, fallbackMessage: string) {
  if (error instanceof Error && error.message !== "") {
    return error.message;
  }
  return fallbackMessage;
}

function ErrorMessage({ errorMessage }: { errorMessage: string | null }) {
  if (!errorMessage) {
    return null;
  }
  return (
    <p className="text-xs text-destructive" role="alert">
      {errorMessage}
    </p>
  );
}

type TypeRowProps = {
  typeDefinition: EntityTypeDefinition;
  entityCount: number;
  isExpanded: boolean;
  isFirst: boolean;
  isLast: boolean;
  onToggleExpanded: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
};

function TypeRow({
  typeDefinition,
  entityCount,
  isExpanded,
  isFirst,
  isLast,
  onToggleExpanded,
  onMoveUp,
  onMoveDown,
}: TypeRowProps) {
  const projectId = useWorkspaceProjectId();
  const updateType = useUpdateType(projectId);
  const [label, setLabel] = useState(typeDefinition.label);
  const [plural, setPlural] = useState(typeDefinition.plural);
  const [startingFields, setStartingFields] = useState<Field[]>(typeDefinition.fields);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fieldsSaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    return () => clearTimeout(fieldsSaveTimer.current);
  }, []);

  /** Shows the change straight away (in the cache); puts the names back if the server says no. */
  async function saveChanges(changes: TypeChanges) {
    try {
      await updateType.mutateAsync({ typeKey: typeDefinition.key, changes });
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(messageOf(error, "Couldn't save the type"));
      setLabel(typeDefinition.label);
      setPlural(typeDefinition.plural);
    }
  }

  function changeStartingFields(changedFields: Field[]) {
    setStartingFields(changedFields);
    clearTimeout(fieldsSaveTimer.current);
    // The server drops half-typed rows (no key yet), so only complete ones are sent.
    fieldsSaveTimer.current = setTimeout(() => {
      const completeFields = changedFields.filter((field) => field.key !== "");
      void saveChanges({ fields: completeFields });
    }, FIELDS_SAVE_DELAY_MILLISECONDS);
  }

  // Read the input's own value: a blur straight after typing can beat the state update.
  function commitLabel(typedLabel: string) {
    const trimmedLabel = typedLabel.trim();
    if (trimmedLabel === "") {
      setLabel(typeDefinition.label);
      return;
    }
    if (trimmedLabel === typeDefinition.label) {
      return;
    }
    // Keep the plural in step while it's still the automatic one.
    const isPluralAutomatic = plural === `${typeDefinition.label}s`;
    if (isPluralAutomatic) {
      const automaticPlural = `${trimmedLabel}s`;
      setPlural(automaticPlural);
      void saveChanges({ label: trimmedLabel, plural: automaticPlural });
      return;
    }
    void saveChanges({ label: trimmedLabel });
  }

  function commitPlural(typedPlural: string) {
    const trimmedPlural = typedPlural.trim();
    if (trimmedPlural === "") {
      setPlural(typeDefinition.plural);
      return;
    }
    if (trimmedPlural !== typeDefinition.plural) {
      void saveChanges({ plural: trimmedPlural });
    }
  }

  return (
    <li className="flex flex-col rounded-xl border">
      <div className="flex items-center gap-1 p-2">
        <ExpandButton
          isExpanded={isExpanded}
          typeLabel={typeDefinition.label}
          onToggleExpanded={onToggleExpanded}
        />
        <TypeIconBadge typeDefinition={typeDefinition} onClick={onToggleExpanded} />
        <TypeNameInputs
          label={label}
          plural={plural}
          onLabelChange={setLabel}
          onPluralChange={setPlural}
          onLabelCommit={commitLabel}
          onPluralCommit={commitPlural}
        />
        <EntityCountLabel entityCount={entityCount} />
        <SmallIconButton
          label="Move up"
          icon={ArrowUpIcon}
          isDisabled={isFirst}
          onClick={onMoveUp}
        />
        <SmallIconButton
          label="Move down"
          icon={ArrowDownIcon}
          isDisabled={isLast}
          onClick={onMoveDown}
        />
        <DeleteTypeButton
          typeDefinition={typeDefinition}
          entityCount={entityCount}
          onError={setErrorMessage}
        />
      </div>
      <div className="px-3 pb-2 empty:hidden">
        <ErrorMessage errorMessage={errorMessage} />
      </div>
      <TypeDetails
        isExpanded={isExpanded}
        typeDefinition={typeDefinition}
        startingFields={startingFields}
        onStartingFieldsChange={changeStartingFields}
        onColorChange={(color) => void saveChanges({ color })}
        onIconChange={(icon) => void saveChanges({ icon })}
      />
    </li>
  );
}

function ExpandButton({
  isExpanded,
  typeLabel,
  onToggleExpanded,
}: {
  isExpanded: boolean;
  typeLabel: string;
  onToggleExpanded: () => void;
}) {
  const label = isExpanded ? `Collapse ${typeLabel}` : `Edit ${typeLabel}`;
  return (
    <button
      type="button"
      className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-expanded={isExpanded}
      aria-label={label}
      onClick={onToggleExpanded}
    >
      <ExpandChevron isExpanded={isExpanded} />
    </button>
  );
}

function ExpandChevron({ isExpanded }: { isExpanded: boolean }) {
  if (isExpanded) {
    return <ChevronDownIcon className="size-3.5" />;
  }
  return <ChevronRightIcon className="size-3.5" />;
}

function TypeIconBadge({
  typeDefinition,
  onClick,
}: {
  typeDefinition: EntityTypeDefinition;
  onClick: () => void;
}) {
  const colorClasses = typeColorClasses(typeDefinition.color);
  return (
    <button
      type="button"
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-lg",
        colorClasses.chip,
      )}
      title="Colour, icon and starting fields"
      aria-hidden
      tabIndex={-1}
      onClick={onClick}
    >
      <TypeIcon icon={typeDefinition.icon} className="size-4" />
    </button>
  );
}

function blurOnEnter(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Enter") {
    event.currentTarget.blur();
  }
}

type TypeNameInputsProps = {
  label: string;
  plural: string;
  onLabelChange: (label: string) => void;
  onPluralChange: (plural: string) => void;
  onLabelCommit: (typedLabel: string) => void;
  onPluralCommit: (typedPlural: string) => void;
};

function TypeNameInputs({
  label,
  plural,
  onLabelChange,
  onPluralChange,
  onLabelCommit,
  onPluralCommit,
}: TypeNameInputsProps) {
  const inputClass =
    "h-7 w-0 min-w-0 rounded-md bg-transparent px-1.5 hover:bg-muted focus:bg-background focus:outline-1 focus:outline-border";

  return (
    <div className="flex min-w-0 flex-1 gap-1">
      <input
        className={cn(inputClass, "flex-1 text-sm font-medium text-foreground")}
        aria-label="Name"
        maxLength={MAX_TYPE_NAME_LENGTH}
        value={label}
        onChange={(event) => onLabelChange(event.target.value)}
        onBlur={(event) => onLabelCommit(event.currentTarget.value)}
        onKeyDown={blurOnEnter}
      />
      <input
        className={cn(inputClass, "flex-1 text-sm text-muted-foreground")}
        aria-label="Plural"
        maxLength={MAX_TYPE_NAME_LENGTH}
        value={plural}
        onChange={(event) => onPluralChange(event.target.value)}
        onBlur={(event) => onPluralCommit(event.currentTarget.value)}
        onKeyDown={blurOnEnter}
      />
    </div>
  );
}

function EntityCountLabel({ entityCount }: { entityCount: number }) {
  let countText = `${entityCount} entries`;
  if (entityCount === 0) {
    countText = "unused";
  }
  if (entityCount === 1) {
    countText = "1 entry";
  }
  return <span className="shrink-0 px-1 text-xs text-muted-foreground">{countText}</span>;
}

function SmallIconButton({
  label,
  icon: Icon,
  isDisabled = false,
  title,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  isDisabled?: boolean;
  title?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
      aria-label={label}
      title={title ?? label}
      disabled={isDisabled}
      onClick={onClick}
    >
      <Icon className="size-3.5" />
    </button>
  );
}

/** Two clicks to delete: the bin, then "Delete". Only possible once nothing uses the type. */
function DeleteTypeButton({
  typeDefinition,
  entityCount,
  onError,
}: {
  typeDefinition: EntityTypeDefinition;
  entityCount: number;
  onError: (errorMessage: string | null) => void;
}) {
  const projectId = useWorkspaceProjectId();
  const deleteType = useDeleteType(projectId);
  const [isConfirming, setIsConfirming] = useState(false);
  const isInUse = entityCount > 0;

  async function handleDelete() {
    try {
      await deleteType.mutateAsync(typeDefinition.key);
    } catch (error) {
      onError(messageOf(error, "Couldn't delete the type"));
      setIsConfirming(false);
    }
  }

  if (isConfirming) {
    return (
      <span className="flex shrink-0 items-center gap-1">
        <Button variant="ghost" size="sm" onClick={() => setIsConfirming(false)}>
          Cancel
        </Button>
        <Button
          variant="destructive"
          size="sm"
          disabled={deleteType.isPending}
          onClick={() => void handleDelete()}
        >
          Delete
        </Button>
      </span>
    );
  }

  let hoverText = `Delete ${typeDefinition.label}`;
  if (entityCount === 1) {
    hoverText = "1 entry uses this type. Delete it first.";
  }
  if (entityCount > 1) {
    hoverText = `${entityCount} entries use this type. Delete them first.`;
  }

  return (
    <SmallIconButton
      label={`Delete ${typeDefinition.label}`}
      title={hoverText}
      icon={Trash2Icon}
      isDisabled={isInUse}
      onClick={() => setIsConfirming(true)}
    />
  );
}

type TypeDetailsProps = {
  isExpanded: boolean;
  typeDefinition: EntityTypeDefinition;
  startingFields: Field[];
  onStartingFieldsChange: (fields: Field[]) => void;
  onColorChange: (color: TypeColor) => void;
  onIconChange: (icon: TypeIconName) => void;
};

function TypeDetails({
  isExpanded,
  typeDefinition,
  startingFields,
  onStartingFieldsChange,
  onColorChange,
  onIconChange,
}: TypeDetailsProps) {
  if (!isExpanded) {
    return null;
  }
  return (
    <div className="flex flex-col gap-3 border-t p-3">
      <DetailsHeading>Colour</DetailsHeading>
      <ColorSwatches selectedColor={typeDefinition.color} onColorChange={onColorChange} />
      <DetailsHeading>Icon</DetailsHeading>
      <IconGrid typeDefinition={typeDefinition} onIconChange={onIconChange} />
      <DetailsHeading>Starting fields</DetailsHeading>
      <FieldsTable
        typeKey={typeDefinition.key}
        fields={startingFields}
        onChange={onStartingFieldsChange}
        isCompact
        choosesLinkTypeInstead
      />
      <p className="text-xs text-muted-foreground">
        New {typeDefinition.plural.toLowerCase()} start with these. Existing ones keep their own
        fields.
      </p>
    </div>
  );
}

function DetailsHeading({ children }: { children: string }) {
  return <h4 className="text-xs font-medium text-muted-foreground">{children}</h4>;
}

function ColorSwatches({
  selectedColor,
  onColorChange,
}: {
  selectedColor: string;
  onColorChange: (color: TypeColor) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {TYPE_COLORS.map((color) => {
        const isSelected = color === selectedColor;
        const selectedClass = isSelected
          ? "ring-2 ring-foreground ring-offset-2 ring-offset-background"
          : "";
        return (
          <button
            key={color}
            type="button"
            className={cn("size-6 rounded-full", typeColorClasses(color).dot, selectedClass)}
            aria-label={color}
            aria-pressed={isSelected}
            title={color}
            onClick={() => onColorChange(color)}
          />
        );
      })}
    </div>
  );
}

function IconGrid({
  typeDefinition,
  onIconChange,
}: {
  typeDefinition: EntityTypeDefinition;
  onIconChange: (icon: TypeIconName) => void;
}) {
  const colorClasses = typeColorClasses(typeDefinition.color);
  return (
    <div className="flex flex-wrap gap-1">
      {TYPE_ICONS.map((iconName) => {
        const isSelected = iconName === typeDefinition.icon;
        const selectedClass = isSelected
          ? colorClasses.chip
          : "text-muted-foreground hover:bg-muted";
        return (
          <button
            key={iconName}
            type="button"
            className={cn("flex size-8 items-center justify-center rounded-lg", selectedClass)}
            aria-label={iconName}
            aria-pressed={isSelected}
            title={iconName}
            onClick={() => onIconChange(iconName)}
          >
            <TypeIcon icon={iconName} className="size-4" />
          </button>
        );
      })}
    </div>
  );
}
