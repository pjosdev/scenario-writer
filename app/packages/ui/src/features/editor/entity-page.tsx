import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Entity } from "@workspace/shared/api-types";
import { linkIds, STORY, type Field } from "@workspace/shared/model";
import { PanelRightOpenIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { DeleteEntityDialog } from "../entities/delete-entity-dialog.tsx";
import { useEntityAutosave } from "../entities/use-entity-autosave.ts";
import { useEntity } from "../entities/use-entity.ts";
import {
  storeEntitySummary,
  useEntitySummary,
  useProjectEntities,
} from "../entities/use-project-entities.ts";
import { FieldsTable } from "../fields/fields-table.tsx";
import { Inspector, PhoneLinks } from "../inspector/inspector.tsx";
import { useInspectorVisibility } from "../inspector/use-inspector-visibility.ts";
import { MediaDropZone } from "../media/media-drop-zone.tsx";
import { useAppMenuShortcuts } from "../shortcuts/use-app-menu-shortcuts.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import { EntityBodyEditor, type EntityBodyEditorHandle } from "./entity-body-editor.tsx";
import { EntityHeader, titleInputId } from "./entity-header.tsx";
import { MobileEditingBar } from "./mobile-editing-bar.tsx";
import { takeTitleFocusRequest } from "./title-focus-request.ts";

/**
 * One entity, open in the editor: its header, fields, media and text, and the links panel.
 * Its route fetches the entity first (loadEntityForEditor), so the data is normally here already.
 */
export function EntityPage({ entityId }: { entityId: string }) {
  const entityQuery = useEntity(entityId);

  if (entityQuery.isError) {
    return <EntityLoadFailed />;
  }
  if (!entityQuery.data) {
    return <EntityLoading />;
  }
  return <LoadedEntityPage key={entityId} entity={entityQuery.data} />;
}

/** The open-entity route's pending screen, shown only when fetching takes a while. */
export function EntityLoading() {
  return <EntityPageMessage message="Loading…" />;
}

/** The open-entity route's error screen. */
export function EntityLoadFailed() {
  return <EntityPageMessage message="Couldn't load this. It may have been deleted." />;
}

function EntityPageMessage({ message }: { message: string }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">
      {message}
    </div>
  );
}

function LoadedEntityPage({ entity }: { entity: Entity }) {
  const projectId = useWorkspaceProjectId();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const autosave = useEntityAutosave(entity.id);
  const { entity: listedEntity } = useEntitySummary(entity.id);
  const inspectorVisibility = useInspectorVisibility();
  const bodyEditor = useRef<EntityBodyEditorHandle>(null);

  const [name, setName] = useState(entity.name);
  const [brokenChipCount, setBrokenChipCount] = useState(0);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const fields = listedEntity?.fields ?? entity.fields;
  const brokenLinkFieldCount = useBrokenLinkFieldCount(fields);
  useAppMenuShortcuts(bodyEditor);

  // A just-created entity opens with its name selected.
  useEffect(() => {
    if (!takeTitleFocusRequest(entity.id)) {
      return;
    }
    const nameInput = document.getElementById(titleInputId(entity.id));
    if (nameInput instanceof HTMLInputElement) {
      nameInput.focus();
      nameInput.select();
    }
  }, [entity.id]);

  // Show the name as typed everywhere at once (sidebar, chips), and save it soon.
  function changeName(newName: string) {
    setName(newName);
    if (listedEntity) {
      storeEntitySummary(queryClient, { ...listedEntity, name: newName });
    }
    autosave.queueSave({ name: newName });
  }

  function changeFields(newFields: Field[]) {
    if (listedEntity) {
      storeEntitySummary(queryClient, { ...listedEntity, fields: newFields });
    }
    autosave.queueSave({ fields: newFields });
  }

  function saveBodyNow(body: unknown) {
    autosave.queueSave({ body });
    void autosave.saveNow();
  }

  function handleDeleted(replacement?: Entity) {
    autosave.discardWaitingChanges();
    setIsDeleteDialogOpen(false);
    if (replacement) {
      void navigate({
        to: "/projects/$projectId/entities/$entityId",
        params: { projectId, entityId: replacement.id },
      });
      return;
    }
    void navigate({ to: "/projects/$projectId", params: { projectId } });
  }

  return (
    <div className="flex min-w-0 flex-1">
      <div className="scrollbar-subtle min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pt-5 pb-24 sm:p-6 sm:pb-24">
          <EntityHeader
            entity={entity}
            name={name}
            onNameChange={changeName}
            saveState={autosave.saveState}
            brokenLinkCount={brokenChipCount + brokenLinkFieldCount}
            onShowFirstBrokenLink={() => bodyEditor.current?.showFirstBrokenChip()}
            onDelete={() => setIsDeleteDialogOpen(true)}
          />
          <EntityFields entity={entity} fields={fields} onFieldsChange={changeFields} />
          <MediaDropZone entityId={entity.id} />
          <EntityBodyEditor
            ref={bodyEditor}
            entity={entity}
            onBodyChange={(body) => autosave.queueSave({ body })}
            onSaveBodyNow={saveBodyNow}
            onBrokenChipCountChange={setBrokenChipCount}
          />
          <PhoneLinks outgoingLinks={entity.outgoing} incomingLinks={entity.incoming} />
        </div>
      </div>
      <InspectorOrShowButton
        entity={entity}
        isOpen={inspectorVisibility.isOpen}
        onOpen={inspectorVisibility.open}
        onCollapse={inspectorVisibility.collapse}
      />
      <MobileEditingBar bodyEditor={bodyEditor} />
      <DeleteEntityDialog
        entity={{ id: entity.id, name, type: entity.type }}
        isOpen={isDeleteDialogOpen}
        onClose={() => setIsDeleteDialogOpen(false)}
        onDeleted={handleDeleted}
      />
    </div>
  );
}

/** Link fields pointing at entities that were deleted. */
function useBrokenLinkFieldCount(fields: Field[]) {
  const projectId = useWorkspaceProjectId();
  const entitiesQuery = useProjectEntities(projectId);
  if (!entitiesQuery.data) {
    return 0;
  }
  const existingIds = new Set(entitiesQuery.data.map((entity) => entity.id));
  const linkedIds = fields.flatMap(linkIds);
  const brokenIds = linkedIds.filter((linkedId) => !existingIds.has(linkedId));
  return brokenIds.length;
}

/** Stories only show fields once they have some; every other type always shows its fields. */
function EntityFields({
  entity,
  fields,
  onFieldsChange,
}: {
  entity: Entity;
  fields: Field[];
  onFieldsChange: (fields: Field[]) => void;
}) {
  const isStoryWithoutFields = entity.type === STORY && fields.length === 0;
  if (isStoryWithoutFields) {
    return null;
  }
  return (
    <FieldsTable
      entityId={entity.id}
      typeKey={entity.type}
      fields={fields}
      onChange={onFieldsChange}
    />
  );
}

function InspectorOrShowButton({
  entity,
  isOpen,
  onOpen,
  onCollapse,
}: {
  entity: Entity;
  isOpen: boolean;
  onOpen: () => void;
  onCollapse: () => void;
}) {
  if (isOpen) {
    return (
      <Inspector
        outgoingLinks={entity.outgoing}
        incomingLinks={entity.incoming}
        onCollapse={onCollapse}
      />
    );
  }
  return (
    <div className="hidden shrink-0 border-l px-4 pt-5 lg:block">
      <button
        type="button"
        className="flex size-7 items-center justify-center rounded-lg border bg-background text-foreground hover:bg-muted"
        aria-label="Show links panel"
        title="Show links panel"
        onClick={onOpen}
      >
        <PanelRightOpenIcon className="size-3.5" />
      </button>
    </div>
  );
}
