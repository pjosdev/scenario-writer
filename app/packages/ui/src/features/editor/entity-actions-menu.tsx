import type { Entity } from "@workspace/shared/api-types";
import { Button } from "@workspace/ui/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/ui/dropdown-menu";
import { ChevronRightIcon, CopyIcon, FilePenIcon, FileCheckIcon, Trash2Icon } from "lucide-react";

import { useSetEntityStatus } from "../entities/use-entity.ts";
import { useCreateEntity, useOpenEntity } from "../entities/use-project-entities.ts";

type EntityActionsMenuProps = {
  entity: Entity;
  /** The name as typed so far (it may not be saved yet). */
  name: string;
  onDelete: () => void;
};

/** The Actions button: Duplicate, Mark as draft / active, Delete. */
export function EntityActionsMenu({ entity, name, onDelete }: EntityActionsMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            className="group h-7 gap-1 rounded-lg pr-1.5 pl-2.5 text-sm text-neutral-800 aria-expanded:border-neutral-300 aria-expanded:bg-neutral-100 dark:text-neutral-200 dark:aria-expanded:border-neutral-700 dark:aria-expanded:bg-neutral-800"
          />
        }
      >
        Actions
        <ChevronRightIcon className="size-3.5 transition-transform group-aria-expanded:rotate-90" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-36 rounded-xl p-1.5 shadow-lg ring-neutral-300 dark:ring-neutral-700"
      >
        <DuplicateItem entity={entity} name={name} />
        <StatusItem entity={entity} />
        <ActionsMenuItem label="Delete" onClick={onDelete}>
          <Trash2Icon />
        </ActionsMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ActionsMenuItem({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  /** The icon, shown on the right. */
  children: React.ReactNode;
}) {
  return (
    <DropdownMenuItem
      className="h-8 justify-between rounded-lg px-2.5 text-sm font-medium [&_svg]:size-3.5"
      onClick={onClick}
    >
      {label}
      {children}
    </DropdownMenuItem>
  );
}

/** A copy with the same type, fields, text and status, opened straight away. */
function DuplicateItem({ entity, name }: { entity: Entity; name: string }) {
  const createEntity = useCreateEntity();
  const openEntity = useOpenEntity();

  async function duplicate() {
    const projectId = entity.projectId;
    if (!projectId) {
      return;
    }
    const copiedEntity = await createEntity.mutateAsync({
      projectId,
      type: entity.type,
      name: `${name} copy`,
      fields: entity.fields,
      body: entity.body,
      status: entity.status,
    });
    openEntity(copiedEntity.id);
  }

  return (
    <ActionsMenuItem label="Duplicate" onClick={() => void duplicate()}>
      <CopyIcon />
    </ActionsMenuItem>
  );
}

function StatusItem({ entity }: { entity: Entity }) {
  const setEntityStatus = useSetEntityStatus();
  const isDraft = entity.status === "draft";

  if (isDraft) {
    return (
      <ActionsMenuItem
        label="Mark active"
        onClick={() => setEntityStatus.mutate({ entityId: entity.id, status: "active" })}
      >
        <FileCheckIcon />
      </ActionsMenuItem>
    );
  }
  return (
    <ActionsMenuItem
      label="Mark draft"
      onClick={() => setEntityStatus.mutate({ entityId: entity.id, status: "draft" })}
    >
      <FilePenIcon />
    </ActionsMenuItem>
  );
}
