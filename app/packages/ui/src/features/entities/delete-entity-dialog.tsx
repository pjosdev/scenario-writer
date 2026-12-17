import { useQueryClient } from "@tanstack/react-query";
import type { Entity, EntitySummary, LinkedEntity } from "@workspace/shared/api-types";
import { STORY, type EntityTypeDefinition, type EntityTypeKey } from "@workspace/shared/model";
import { Button } from "@workspace/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog";
import { Input } from "@workspace/ui/components/ui/input";
import { Label } from "@workspace/ui/components/ui/label";
import { cn } from "@workspace/ui/lib/utils";
import { TriangleAlertIcon } from "lucide-react";
import { createElement, useState, type FormEvent } from "react";

import { queryKeys } from "../api/query-keys.ts";
import { useApiClient } from "../app/app-providers.tsx";
import { useProject } from "../projects/use-projects.ts";
import { typeColorClasses, typeIconComponent } from "../types/type-styles.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import { EntityChip } from "./entity-chip.tsx";
import { forgetEntitySummary, storeEntitySummary } from "./use-project-entities.ts";

/**
 * Deleting an entity takes up to three steps:
 *   1. the usual "Delete X?" check;
 *   2. if other entities link to it: "Deleting X will break links in N others. Replace it?";
 *   3. yes: name the replacement, and every chip, @x.field reference and link field moves onto it.
 * Saying no deletes it, and those links show as red broken chips until someone relinks or removes them.
 */
type DeleteStep =
  | { kind: "confirm" }
  | { kind: "links"; linkingEntities: LinkedEntity[] }
  | { kind: "replace"; linkingEntities: LinkedEntity[] };

type DeleteEntityDialogProps = {
  entity: Pick<EntitySummary, "id" | "name" | "type">;
  isOpen: boolean;
  onClose: () => void;
  /** Called after the delete. `replacement` is set when the links were moved onto a new entity. */
  onDeleted: (replacement?: Entity) => void;
};

export function DeleteEntityDialog({
  entity,
  isOpen,
  onClose,
  onDeleted,
}: DeleteEntityDialogProps) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const projectId = useWorkspaceProjectId();
  const [step, setStep] = useState<DeleteStep>({ kind: "confirm" });
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const shownName = displayNameOf(entity.name);

  async function runStep(stepAction: () => Promise<void>) {
    setIsBusy(true);
    setErrorMessage(null);
    try {
      await stepAction();
    } catch {
      setErrorMessage("Something went wrong. Nothing was deleted.");
    } finally {
      setIsBusy(false);
    }
  }

  /** Step 1: ask the server who links here (not the possibly stale inspector), then delete or warn. */
  async function checkLinksThenDelete() {
    const freshEntity = await apiClient.entities.get(entity.id);
    const linkingEntities = uniqueLinkingEntities(freshEntity.incoming, entity.id);
    if (linkingEntities.length > 0) {
      setStep({ kind: "links", linkingEntities });
      return;
    }
    await deleteWithoutReplacing();
  }

  async function deleteWithoutReplacing() {
    await apiClient.entities.delete(entity.id);
    forgetEntitySummary(queryClient, projectId, entity.id);
    queryClient.removeQueries({ queryKey: queryKeys.entity(entity.id) });
    await invalidateEntities(queryClient);
    closeAndReset();
    onDeleted();
  }

  async function replaceThenDelete(replacementName: string, replacementType: EntityTypeKey) {
    const replaceResult = await apiClient.entities.replace(entity.id, {
      name: replacementName,
      type: replacementType,
    });
    const replacement = replaceResult.entity;
    forgetEntitySummary(queryClient, projectId, entity.id);
    queryClient.removeQueries({ queryKey: queryKeys.entity(entity.id) });
    storeEntitySummary(queryClient, replacement);
    queryClient.setQueryData(queryKeys.entity(replacement.id), replacement);
    for (const updatedEntityId of replaceResult.updated) {
      await queryClient.invalidateQueries({ queryKey: queryKeys.entity(updatedEntityId) });
    }
    // Their fields (link fields included) changed too, so reload the list.
    await queryClient.invalidateQueries({ queryKey: queryKeys.projectEntities(projectId) });
    closeAndReset();
    onDeleted(replacement);
  }

  function closeAndReset() {
    setStep({ kind: "confirm" });
    setErrorMessage(null);
    onClose();
  }

  function closeWhenDismissed(isNowOpen: boolean) {
    if (isNowOpen) {
      return;
    }
    if (isBusy) {
      return;
    }
    closeAndReset();
  }

  return (
    <Dialog open={isOpen} onOpenChange={closeWhenDismissed}>
      <DialogContent>
        <DeleteStepContent
          step={step}
          entity={entity}
          shownName={shownName}
          isBusy={isBusy}
          onCancel={closeAndReset}
          onConfirm={() => void runStep(checkLinksThenDelete)}
          onDeleteWithoutReplacing={() => void runStep(deleteWithoutReplacing)}
          onStepChange={setStep}
          onReplace={(replacementName, replacementType) =>
            void runStep(() => replaceThenDelete(replacementName, replacementType))
          }
        />
        <DeleteError errorMessage={errorMessage} />
      </DialogContent>
    </Dialog>
  );
}

function displayNameOf(name: string) {
  const trimmedName = name.trim();
  if (trimmedName === "") {
    return "this entry";
  }
  return trimmedName;
}

/** The entities linking here, each once, leaving out the entity itself (a link to itself breaks nothing). */
function uniqueLinkingEntities(incomingLinks: LinkedEntity[], deletedEntityId: string) {
  const seenIds = new Set<string>();
  const linkingEntities: LinkedEntity[] = [];
  for (const incomingLink of incomingLinks) {
    if (incomingLink.id === deletedEntityId) {
      continue;
    }
    if (seenIds.has(incomingLink.id)) {
      continue;
    }
    seenIds.add(incomingLink.id);
    linkingEntities.push(incomingLink);
  }
  return linkingEntities;
}

/** Every open entity's links may have changed, so mark them all stale. */
async function invalidateEntities(queryClient: ReturnType<typeof useQueryClient>) {
  await queryClient.invalidateQueries({ queryKey: ["entities"] });
}

type DeleteStepContentProps = {
  step: DeleteStep;
  entity: Pick<EntitySummary, "id" | "name" | "type">;
  shownName: string;
  isBusy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onDeleteWithoutReplacing: () => void;
  onStepChange: (step: DeleteStep) => void;
  onReplace: (replacementName: string, replacementType: EntityTypeKey) => void;
};

function DeleteStepContent(props: DeleteStepContentProps) {
  const { step } = props;
  if (step.kind === "links") {
    return <BrokenLinksStep {...props} linkingEntities={step.linkingEntities} />;
  }
  if (step.kind === "replace") {
    return <ReplaceStep {...props} linkingEntities={step.linkingEntities} />;
  }
  return <ConfirmStep {...props} />;
}

function ConfirmStep({ shownName, isBusy, onCancel, onConfirm }: DeleteStepContentProps) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Delete “{shownName}”?</DialogTitle>
        <DialogDescription>
          This deletes its text, fields and media. It can't be undone.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="ghost" disabled={isBusy} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="destructive" disabled={isBusy} autoFocus onClick={onConfirm}>
          {isBusy ? "Checking…" : "Delete"}
        </Button>
      </DialogFooter>
    </>
  );
}

function BrokenLinksStep({
  shownName,
  isBusy,
  linkingEntities,
  onCancel,
  onDeleteWithoutReplacing,
  onStepChange,
}: DeleteStepContentProps & { linkingEntities: LinkedEntity[] }) {
  const linkingCount = linkingEntities.length;
  const othersText = linkingCount === 1 ? "other entry" : "others";

  return (
    <>
      <DialogHeader>
        <DialogTitle>Delete “{shownName}”?</DialogTitle>
      </DialogHeader>
      <div
        className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200"
        role="alert"
      >
        <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
        <p>
          Deleting <strong className="font-medium">{shownName}</strong> will break links in{" "}
          {linkingCount} {othersText}:
        </p>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {linkingEntities.map((linkingEntity) => (
          <li key={linkingEntity.id}>
            <EntityChip
              entityId={linkingEntity.id}
              fallbackName={linkingEntity.name}
              fallbackType={linkingEntity.type}
            />
          </li>
        ))}
      </ul>
      <DialogDescription>
        Create a new entry to replace it? Their links will point to the new one instead.
      </DialogDescription>
      <DialogFooter>
        <Button variant="ghost" disabled={isBusy} onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="outline"
          disabled={isBusy}
          title="Delete it; those links show as red broken chips"
          onClick={onDeleteWithoutReplacing}
        >
          No, just delete
        </Button>
        <Button
          disabled={isBusy}
          autoFocus
          onClick={() => onStepChange({ kind: "replace", linkingEntities })}
        >
          Yes, replace it
        </Button>
      </DialogFooter>
    </>
  );
}

function ReplaceStep({
  entity,
  shownName,
  isBusy,
  linkingEntities,
  onStepChange,
  onReplace,
}: DeleteStepContentProps & { linkingEntities: LinkedEntity[] }) {
  const projectId = useWorkspaceProjectId();
  const { project } = useProject(projectId);
  const [replacementName, setReplacementName] = useState(entity.name);
  const [replacementType, setReplacementType] = useState<EntityTypeKey>(entity.type);

  const linkingCount = linkingEntities.length;
  const entriesText = linkingCount === 1 ? "entry" : "entries";
  const trimmedName = replacementName.trim();
  const projectTypes = project?.types ?? [];

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    let nameToUse = trimmedName;
    if (nameToUse === "") {
      nameToUse = entity.name;
    }
    onReplace(nameToUse, replacementType);
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>Replace with a new entry</DialogTitle>
        <DialogDescription>
          The links in {linkingCount} {entriesText} will point here, then{" "}
          <strong className="font-medium">{shownName}</strong> is deleted. The new entry keeps its
          field names, empty.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor="replacement-name">Name</Label>
        <Input
          id="replacement-name"
          autoFocus
          maxLength={200}
          value={replacementName}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setReplacementName(event.target.value)}
        />
      </div>
      <ReplacementTypePicker
        entityType={entity.type}
        projectTypes={projectTypes}
        selectedType={replacementType}
        onSelectType={setReplacementType}
      />
      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          disabled={isBusy}
          onClick={() => onStepChange({ kind: "links", linkingEntities })}
        >
          Back
        </Button>
        <Button type="submit" disabled={isBusy || trimmedName === ""}>
          {isBusy ? "Replacing…" : `Create and delete “${shownName}”`}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A story is replaced by a story; anything else can become any of the project's types. */
function ReplacementTypePicker({
  entityType,
  projectTypes,
  selectedType,
  onSelectType,
}: {
  entityType: EntityTypeKey;
  projectTypes: EntityTypeDefinition[];
  selectedType: EntityTypeKey;
  onSelectType: (typeKey: EntityTypeKey) => void;
}) {
  const isStory = entityType === STORY;
  const hasChoice = projectTypes.length > 1;
  if (isStory || !hasChoice) {
    return null;
  }
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Type">
      {projectTypes.map((typeDefinition) => (
        <ReplacementTypeOption
          key={typeDefinition.key}
          typeDefinition={typeDefinition}
          isSelected={typeDefinition.key === selectedType}
          onSelect={() => onSelectType(typeDefinition.key)}
        />
      ))}
    </div>
  );
}

function ReplacementTypeOption({
  typeDefinition,
  isSelected,
  onSelect,
}: {
  typeDefinition: EntityTypeDefinition;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const colorClasses = typeColorClasses(typeDefinition.color);
  const typeIcon = createElement(typeIconComponent(typeDefinition.icon), { className: "size-3" });
  const selectedClass = isSelected
    ? cn(colorClasses.chip, "outline-2 -outline-offset-2 outline-current")
    : "bg-muted text-muted-foreground hover:text-foreground";

  return (
    <button
      type="button"
      role="radio"
      aria-checked={isSelected}
      className={cn(
        "flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium",
        selectedClass,
      )}
      onClick={onSelect}
    >
      {typeIcon}
      {typeDefinition.label}
    </button>
  );
}

function DeleteError({ errorMessage }: { errorMessage: string | null }) {
  if (!errorMessage) {
    return null;
  }
  return (
    <p className="text-sm text-destructive" role="alert">
      {errorMessage}
    </p>
  );
}
