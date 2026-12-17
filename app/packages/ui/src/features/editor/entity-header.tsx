import type { Entity } from "@workspace/shared/api-types";
import { cn } from "@workspace/ui/lib/utils";
import { TriangleAlertIcon } from "lucide-react";

import type { SaveState } from "../entities/use-entity-autosave.ts";
import { useTypeDefinition } from "../types/type-definitions.ts";
import { typeColorClasses } from "../types/type-styles.ts";
import { EntityActionsMenu } from "./entity-actions-menu.tsx";

type EntityHeaderProps = {
  entity: Entity;
  name: string;
  onNameChange: (name: string) => void;
  saveState: SaveState;
  brokenLinkCount: number;
  onShowFirstBrokenLink: () => void;
  onDelete: () => void;
};

/** The top of the editor: the name, type and created date, link counts and the Actions menu. */
export function EntityHeader({
  entity,
  name,
  onNameChange,
  saveState,
  brokenLinkCount,
  onShowFirstBrokenLink,
  onDelete,
}: EntityHeaderProps) {
  const typeDefinition = useTypeDefinition(entity.type);
  // "Linked to" takes the entity's type colour, like its chips.
  const typeColorClass = typeColorClasses(typeDefinition.color).chip;

  return (
    <header className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <NameInput entityId={entity.id} name={name} onNameChange={onNameChange} />
        <TypeAndCreatedDate entity={entity} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <LinkCountPill
            label="Linked to"
            linkCount={entity.outgoing.length}
            colorClass={typeColorClass}
          />
          <LinkCountPill
            label="Linked from"
            linkCount={entity.incoming.length}
            colorClass="bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
          />
          <BrokenLinksPill brokenLinkCount={brokenLinkCount} onClick={onShowFirstBrokenLink} />
          <SaveStateText saveState={saveState} />
        </div>
        <EntityActionsMenu entity={entity} name={name} onDelete={onDelete} />
      </div>
    </header>
  );
}

function NameInput({
  entityId,
  name,
  onNameChange,
}: {
  entityId: string;
  name: string;
  onNameChange: (name: string) => void;
}) {
  return (
    <input
      id={titleInputId(entityId)}
      className="min-w-0 flex-1 bg-transparent text-2xl font-medium text-foreground outline-none placeholder:text-muted-foreground"
      aria-label="Name"
      placeholder="Untitled"
      value={name}
      onChange={(event) => onNameChange(event.target.value)}
    />
  );
}

/** The name input's id, so a newly created entity can focus and select its name. */
export function titleInputId(entityId: string) {
  return `entity-name-${entityId}`;
}

function TypeAndCreatedDate({ entity }: { entity: Entity }) {
  const typeDefinition = useTypeDefinition(entity.type);
  const createdDate = new Date(entity.createdAt).toLocaleDateString(undefined, {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });

  return (
    <div className="flex shrink-0 flex-col items-end gap-1 pt-1 text-right text-xs text-neutral-600 dark:text-neutral-400">
      <span className={cn("font-medium", typeColorClasses(typeDefinition.color).text)}>
        {typeDefinition.label}
      </span>
      <span>Created {createdDate}</span>
    </div>
  );
}

function LinkCountPill({
  label,
  linkCount,
  colorClass,
}: {
  label: string;
  linkCount: number;
  colorClass: string;
}) {
  return (
    <span className={cn("rounded-full px-2 py-1 text-xs", colorClass)}>
      {label} <span className="font-medium">{linkCount}</span>
    </span>
  );
}

/** Chips in the text pointing at deleted entities. Clicking shows the first one. */
function BrokenLinksPill({
  brokenLinkCount,
  onClick,
}: {
  brokenLinkCount: number;
  onClick: () => void;
}) {
  if (brokenLinkCount === 0) {
    return null;
  }
  let label = `${brokenLinkCount} broken links`;
  if (brokenLinkCount === 1) {
    label = "1 broken link";
  }
  return (
    <button
      type="button"
      className="flex items-center gap-1 rounded-full bg-red-100 px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-200 dark:bg-red-950 dark:text-red-300"
      title="Show the first one. Click a red chip to relink or remove it."
      onClick={onClick}
    >
      <TriangleAlertIcon className="size-3" />
      {label}
    </button>
  );
}

function SaveStateText({ saveState }: { saveState: SaveState }) {
  if (saveState === "failed") {
    return <span className="text-xs text-destructive">Save failed</span>;
  }
  if (saveState === "waiting" || saveState === "saving") {
    return <span className="text-xs text-muted-foreground">Saving…</span>;
  }
  return null;
}
