import {
  cleanKey,
  linkIds,
  RESERVED_KEYS,
  withLinkIds,
  type EntityTypeKey,
  type Field,
} from "@workspace/shared/model";
import { cn } from "@workspace/ui/lib/utils";
import { Link2Icon, ListPlusIcon, PlusIcon, TypeIcon, XIcon, type LucideIcon } from "lucide-react";
import { useRef } from "react";

import { EntityChip } from "../entities/entity-chip.tsx";
import { useProjectEntities } from "../entities/use-project-entities.ts";
import { useTypeDefinition } from "../types/type-definitions.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import { ClearButton, EntityPicker } from "./entity-picker.tsx";

type FieldsTableProps = {
  /** The entity whose fields these are (it can't link to itself). Absent for a type's starting fields. */
  entityId?: string;
  typeKey: EntityTypeKey;
  fields: Field[];
  onChange: (fields: Field[]) => void;
  /** Tighter rows, for the types dialog. */
  isCompact?: boolean;
  /** A type's starting fields: a link field picks the type it links to, not an entity. */
  choosesLinkTypeInstead?: boolean;
};

/**
 * A Notion-style list of fields: a key and a value per row. Keys are identifiers, so the text can
 * refer to a field as @name.key.
 */
export function FieldsTable({
  entityId,
  typeKey,
  fields,
  onChange,
  isCompact = false,
  choosesLinkTypeInstead = false,
}: FieldsTableProps) {
  const fieldsListRef = useRef<HTMLDivElement>(null);
  const startingFields = useTypeDefinition(typeKey).fields;
  const suggestedKeys = useSuggestedKeys(typeKey, fields, startingFields);
  const suggestedKeysListId = `field-keys-${typeKey}`;

  function changeField(fieldIndex: number, changes: Partial<Field>) {
    const changedFields = fields.map((field, index) => {
      if (index !== fieldIndex) {
        return field;
      }
      return { ...field, ...changes };
    });
    onChange(changedFields);
  }

  function replaceField(fieldIndex: number, replacement: Field) {
    const changedFields = fields.map((field, index) => {
      if (index !== fieldIndex) {
        return field;
      }
      return replacement;
    });
    onChange(changedFields);
  }

  function removeField(fieldIndex: number) {
    const remainingFields = fields.filter((_field, index) => index !== fieldIndex);
    onChange(remainingFields);
  }

  function addField() {
    onChange([...fields, { key: "", kind: "text", value: "" }]);
    // Focus the new row's key once it has rendered.
    setTimeout(() => {
      const keyInputs =
        fieldsListRef.current?.querySelectorAll<HTMLInputElement>("[data-field-key-input]");
      const newestKeyInput = keyInputs?.[keyInputs.length - 1];
      newestKeyInput?.focus();
    });
  }

  return (
    <div ref={fieldsListRef} className={cn("flex flex-col", isCompact ? "gap-0.5" : "gap-1")}>
      <datalist id={suggestedKeysListId}>
        {suggestedKeys.map((suggestedKey) => (
          <option key={suggestedKey} value={suggestedKey} />
        ))}
      </datalist>
      {fields.map((field, fieldIndex) => (
        <FieldRow
          // Rows have no id of their own and a half-typed key changes on every keystroke.
          // oxlint-disable-next-line react/no-array-index-key
          key={fieldIndex}
          field={field}
          keyProblem={keyProblemFor(fields, fieldIndex)}
          suggestedKeysListId={suggestedKeysListId}
          startingFields={startingFields}
          entityId={entityId}
          choosesLinkTypeInstead={choosesLinkTypeInstead}
          onChange={(changes) => changeField(fieldIndex, changes)}
          onReplace={(replacement) => replaceField(fieldIndex, replacement)}
          onRemove={() => removeField(fieldIndex)}
        />
      ))}
      <AddFieldButton onAdd={addField} />
    </div>
  );
}

/** Keys already used on other entities of the same type, plus the type's starting fields, minus ones here. */
function useSuggestedKeys(typeKey: EntityTypeKey, fields: Field[], startingFields: Field[]) {
  const projectId = useWorkspaceProjectId();
  const entitiesQuery = useProjectEntities(projectId);
  const entities = entitiesQuery.data ?? [];

  const suggestedKeys = new Set(startingFields.map((startingField) => startingField.key));
  for (const entity of entities) {
    if (entity.type !== typeKey) {
      continue;
    }
    for (const field of entity.fields) {
      if (field.key !== "") {
        suggestedKeys.add(field.key);
      }
    }
  }
  for (const field of fields) {
    suggestedKeys.delete(field.key);
  }
  return [...suggestedKeys];
}

/** Why a row's key won't work, or null when it's fine. */
function keyProblemFor(fields: Field[], fieldIndex: number) {
  const field = fields[fieldIndex];
  if (!field) {
    return null;
  }
  if (field.key === "") {
    return "Needs a name";
  }
  if (RESERVED_KEYS.includes(field.key)) {
    return `"${field.key}" is built in`;
  }
  const firstIndexWithThisKey = fields.findIndex((candidate) => candidate.key === field.key);
  if (firstIndexWithThisKey !== fieldIndex) {
    return "Duplicate";
  }
  return null;
}

type FieldKindName = "text" | "one link" | "many links";

function fieldKindName(field: Field): FieldKindName {
  if (field.kind === "text") {
    return "text";
  }
  if (field.multi) {
    return "many links";
  }
  return "one link";
}

const KIND_HELP: Record<FieldKindName, string> = {
  text: "Plain text. Click to link an entity instead",
  "one link": "Links one entity. Click to allow several",
  "many links": "Links several entities. Click for plain text",
};

const KIND_ICONS: Record<FieldKindName, LucideIcon> = {
  text: TypeIcon,
  "one link": Link2Icon,
  "many links": ListPlusIcon,
};

/**
 * The kind button cycles: plain text → one link → many links → plain text.
 * Going between one and many keeps what's linked (many → one keeps the first).
 */
function nextKindChanges(field: Field): Partial<Field> {
  const kindName = fieldKindName(field);
  if (kindName === "text") {
    return { kind: "entity", value: "", multi: undefined };
  }
  if (kindName === "one link") {
    return { multi: true };
  }
  return { kind: "text", value: "", refType: undefined, multi: undefined };
}

type FieldRowProps = {
  field: Field;
  keyProblem: string | null;
  suggestedKeysListId: string;
  startingFields: Field[];
  entityId: string | undefined;
  choosesLinkTypeInstead: boolean;
  onChange: (changes: Partial<Field>) => void;
  onReplace: (replacement: Field) => void;
  onRemove: () => void;
};

function FieldRow({
  field,
  keyProblem,
  suggestedKeysListId,
  startingFields,
  entityId,
  choosesLinkTypeInstead,
  onChange,
  onReplace,
  onRemove,
}: FieldRowProps) {
  function handleKeyChange(typedKey: string) {
    const newKey = cleanKey(typedKey);
    // Picking a known key adopts its kind (e.g. "location" becomes a link to a place).
    const matchingStartingField = startingFields.find(
      (startingField) => startingField.key === newKey,
    );
    const isValueEmpty = field.value === "";
    if (matchingStartingField && isValueEmpty) {
      onChange({
        key: newKey,
        kind: matchingStartingField.kind,
        refType: matchingStartingField.refType,
        multi: matchingStartingField.multi,
      });
      return;
    }
    onChange({ key: newKey });
  }

  return (
    <div className="group flex items-start gap-2">
      <FieldKeyInput
        fieldKey={field.key}
        keyProblem={keyProblem}
        suggestedKeysListId={suggestedKeysListId}
        onKeyChange={handleKeyChange}
      />
      <div className="flex min-w-0 flex-1 items-center">
        <FieldValueEditor
          field={field}
          entityId={entityId}
          choosesLinkTypeInstead={choosesLinkTypeInstead}
          onChange={onChange}
          onReplace={onReplace}
        />
      </div>
      <FieldKindButton field={field} onCycleKind={() => onChange(nextKindChanges(field))} />
      <RowIconButton label={`Remove ${field.key || "field"}`} icon={XIcon} onClick={onRemove} />
    </div>
  );
}

function FieldKeyInput({
  fieldKey,
  keyProblem,
  suggestedKeysListId,
  onKeyChange,
}: {
  fieldKey: string;
  keyProblem: string | null;
  suggestedKeysListId: string;
  onKeyChange: (typedKey: string) => void;
}) {
  let hoverText = "Reference as @…";
  if (fieldKey !== "") {
    hoverText = `Reference as @….${fieldKey}`;
  }
  if (keyProblem) {
    hoverText = keyProblem;
  }
  const problemClass = keyProblem ? "text-destructive" : "text-muted-foreground";

  return (
    <input
      data-field-key-input
      className={cn(
        "h-8 w-32 shrink-0 rounded-lg bg-transparent px-2 text-sm placeholder:text-muted-foreground/60 hover:bg-muted focus:bg-background focus:outline-1 focus:outline-border",
        problemClass,
      )}
      value={fieldKey}
      list={suggestedKeysListId}
      placeholder="field"
      aria-label="Field name"
      aria-invalid={keyProblem !== null}
      title={hoverText}
      onChange={(event) => onKeyChange(event.target.value)}
    />
  );
}

function FieldValueEditor({
  field,
  entityId,
  choosesLinkTypeInstead,
  onChange,
  onReplace,
}: {
  field: Field;
  entityId: string | undefined;
  choosesLinkTypeInstead: boolean;
  onChange: (changes: Partial<Field>) => void;
  onReplace: (replacement: Field) => void;
}) {
  if (field.kind === "text") {
    return (
      <input
        className="h-8 w-full rounded-lg bg-transparent px-2 text-sm text-foreground placeholder:text-muted-foreground/60 hover:bg-muted focus:bg-background focus:outline-1 focus:outline-border"
        value={field.value}
        placeholder="empty"
        aria-label={`${field.key || "Field"} value`}
        onChange={(event) => onChange({ value: event.target.value })}
      />
    );
  }

  if (choosesLinkTypeInstead) {
    return (
      <EntityPicker
        value={field.value}
        linkTypeKey={field.refType}
        onChange={(linkedEntityId) => onChange({ value: linkedEntityId })}
        onLinkTypeChange={(linkTypeKey) => onChange({ refType: linkTypeKey })}
      />
    );
  }

  if (field.multi) {
    return (
      <MultiLinkPicker
        field={field}
        excludedEntityId={entityId}
        onLinkedIdsChange={(linkedIds) => onReplace(withLinkIds(field, linkedIds))}
      />
    );
  }

  return (
    <EntityPicker
      value={field.value}
      linkTypeKey={field.refType}
      excludedEntityId={entityId}
      onChange={(linkedEntityId) => onChange({ value: linkedEntityId })}
    />
  );
}

/** Several linked entities: a chip per link (with remove), then a picker to add another. */
function MultiLinkPicker({
  field,
  excludedEntityId,
  onLinkedIdsChange,
}: {
  field: Field;
  excludedEntityId: string | undefined;
  onLinkedIdsChange: (linkedIds: string[]) => void;
}) {
  const linkedIds = linkIds(field);
  let placeholder: string | undefined = undefined;
  if (linkedIds.length > 0) {
    placeholder = "Add another…";
  }

  function addLink(linkedEntityId: string) {
    if (linkedEntityId === "") {
      return;
    }
    onLinkedIdsChange([...linkedIds, linkedEntityId]);
  }

  function removeLink(removedEntityId: string) {
    const remainingIds = linkedIds.filter((linkedId) => linkedId !== removedEntityId);
    onLinkedIdsChange(remainingIds);
  }

  return (
    <div className="flex w-full flex-wrap items-center gap-1">
      {linkedIds.map((linkedId) => (
        <span key={linkedId} className="inline-flex items-center gap-0.5">
          <EntityChip entityId={linkedId} fallbackName="" fallbackType={field.refType ?? ""} />
          <ClearButton label="Remove link" onClear={() => removeLink(linkedId)} />
        </span>
      ))}
      <div className="min-w-32 flex-1">
        <EntityPicker
          value=""
          linkTypeKey={field.refType}
          excludedEntityId={excludedEntityId}
          excludedEntityIds={linkedIds}
          placeholder={placeholder}
          onChange={addLink}
        />
      </div>
    </div>
  );
}

function FieldKindButton({ field, onCycleKind }: { field: Field; onCycleKind: () => void }) {
  const kindName = fieldKindName(field);
  return (
    <RowIconButton label={KIND_HELP[kindName]} icon={KIND_ICONS[kindName]} onClick={onCycleKind} />
  );
}

function RowIconButton({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon className="size-3.5" />
    </button>
  );
}

function AddFieldButton({ onAdd }: { onAdd: () => void }) {
  return (
    <button
      type="button"
      className="flex h-8 w-fit items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
      onClick={onAdd}
    >
      <PlusIcon className="size-3.5" />
      Add field
    </button>
  );
}
