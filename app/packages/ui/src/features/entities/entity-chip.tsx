import type { EntityTypeKey } from "@workspace/shared/model";
import { cn } from "@workspace/ui/lib/utils";
import { TriangleAlertIcon } from "lucide-react";
import type { MouseEvent } from "react";

import { useTypeDefinition } from "../types/type-definitions.ts";
import { TypeIcon } from "../types/type-icon.tsx";
import { typeColorClasses } from "../types/type-styles.ts";
import { useEntitySummary, useOpenEntity } from "./use-project-entities.ts";

type EntityChipProps = {
  entityId: string;
  /** Shown until the project's entity list has loaded (the name stored in the text, for example). */
  fallbackName: string;
  fallbackType: EntityTypeKey;
  /** The link's relation (a link field's key), shown after the name. */
  relation?: string | null;
  /** Hover text, instead of "Open <name>". */
  title?: string;
  /** What clicking a broken chip (its entity was deleted) does. Without it, broken chips do nothing. */
  onBrokenClick?: () => void;
};

/**
 * An entity's name on its type's colour, with the type's icon. Clicking it opens the entity.
 * The name and colour are read live from the project's list, so a rename shows everywhere at once.
 * If the entity was deleted it turns into a red warning chip.
 */
export function EntityChip({
  entityId,
  fallbackName,
  fallbackType,
  relation = null,
  title,
  onBrokenClick,
}: EntityChipProps) {
  const { entity, hasLoaded } = useEntitySummary(entityId);
  const openEntity = useOpenEntity();
  const typeDefinition = useTypeDefinition(entity?.type ?? fallbackType);

  const isBroken = hasLoaded && !entity;
  const name = entity?.name ?? fallbackName;

  if (isBroken) {
    return <BrokenChip name={name} onBrokenClick={onBrokenClick} onMouseDown={keepEditorFocus} />;
  }

  const colorClasses = typeColorClasses(typeDefinition.color);
  const hoverText = title ?? openEntityTitle(name, relation);

  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center gap-1 rounded-lg py-1 pr-1.5 pl-2 align-baseline text-sm leading-4 font-medium hover:brightness-95",
        colorClasses.chip,
      )}
      title={hoverText}
      onMouseDown={keepEditorFocus}
      onClick={() => openEntity(entityId)}
    >
      <span>{name}</span>
      <ChipRelation relation={relation} />
      <span className="flex size-4 items-center justify-center rounded-full bg-background">
        <TypeIcon icon={typeDefinition.icon} className={cn("size-3", colorClasses.text)} />
      </span>
    </button>
  );
}

/** Keeps the editor's selection where it is when a chip in the text is clicked. */
function keepEditorFocus(event: MouseEvent) {
  event.preventDefault();
}

function openEntityTitle(name: string, relation: string | null) {
  if (relation) {
    return `Open ${name} (${relation})`;
  }
  return `Open ${name}`;
}

function ChipRelation({ relation }: { relation: string | null }) {
  if (!relation) {
    return null;
  }
  return <span className="font-normal opacity-75">· {relation}</span>;
}

function BrokenChip({
  name,
  onBrokenClick,
  onMouseDown,
}: {
  name: string;
  onBrokenClick: (() => void) | undefined;
  onMouseDown: (event: MouseEvent) => void;
}) {
  const shownName = name === "" ? "Deleted" : name;
  let hoverText = `Broken link: ${shownName} was deleted.`;
  if (onBrokenClick) {
    hoverText = `${hoverText} Click to link something else or remove it.`;
  }

  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded-lg bg-red-50 py-1 pr-1.5 pl-2 align-baseline text-sm leading-4 font-medium text-red-600 outline-1 -outline-offset-1 outline-red-300 dark:bg-red-950 dark:text-red-300 dark:outline-red-800"
      title={hoverText}
      disabled={!onBrokenClick}
      onMouseDown={onMouseDown}
      onClick={onBrokenClick}
    >
      <span className="line-through">{shownName}</span>
      <TriangleAlertIcon className="size-3" />
    </button>
  );
}
