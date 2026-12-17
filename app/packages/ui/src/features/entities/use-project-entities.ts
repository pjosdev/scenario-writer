import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { Entity, EntitySummary } from "@workspace/shared/api-types";
import { STORY, type EntityTypeDefinition } from "@workspace/shared/model";

import type { NewEntityInput } from "../api/api-client.ts";
import { queryKeys } from "../api/query-keys.ts";
import { useApiClient } from "../app/app-providers.tsx";
import { requestTitleFocus } from "../editor/title-focus-request.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";

/**
 * Every entity in a project, without bodies: the sidebar's lists, and the live names and colours of
 * chips in the text (so a rename shows everywhere at once).
 */
export function useProjectEntities(projectId: string) {
  const apiClient = useApiClient();
  return useQuery({
    queryKey: queryKeys.projectEntities(projectId),
    queryFn: () => apiClient.entities.listInProject(projectId),
  });
}

/** One entity of the open project from the list, or undefined (still loading, or deleted). */
export function useEntitySummary(entityId: string) {
  const projectId = useWorkspaceProjectId();
  const entitiesQuery = useProjectEntities(projectId);
  const entities = entitiesQuery.data ?? [];
  const entity = entities.find((candidate) => candidate.id === entityId);
  return { entity, hasLoaded: entitiesQuery.isSuccess };
}

/** Put a saved entity into the project's list (added, or replacing the old copy). */
export function storeEntitySummary(queryClient: QueryClient, savedEntity: EntitySummary) {
  const projectId = savedEntity.projectId;
  if (!projectId) {
    return;
  }
  const summary = summaryOf(savedEntity);
  queryClient.setQueryData<EntitySummary[]>(queryKeys.projectEntities(projectId), (entities) => {
    if (!entities) {
      return entities;
    }
    const isAlreadyListed = entities.some((entity) => entity.id === summary.id);
    if (!isAlreadyListed) {
      return [...entities, summary];
    }
    return entities.map((entity) => {
      if (entity.id === summary.id) {
        return summary;
      }
      return entity;
    });
  });
}

/** Take an entity out of the project's list. */
export function forgetEntitySummary(queryClient: QueryClient, projectId: string, entityId: string) {
  queryClient.setQueryData<EntitySummary[]>(queryKeys.projectEntities(projectId), (entities) => {
    if (!entities) {
      return entities;
    }
    return entities.filter((entity) => entity.id !== entityId);
  });
}

/** An entity's summary fields only: a full Entity also carries its body and links. */
function summaryOf(entity: EntitySummary | Entity): EntitySummary {
  return {
    id: entity.id,
    projectId: entity.projectId,
    type: entity.type,
    name: entity.name,
    fields: entity.fields,
    status: entity.status,
    coverId: entity.coverId,
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
  };
}

/** Open an entity in the editor. */
export function useOpenEntity() {
  const projectId = useWorkspaceProjectId();
  const navigate = useNavigate();
  return function openEntity(entityId: string) {
    void navigate({
      to: "/projects/$projectId/entities/$entityId",
      params: { projectId, entityId },
    });
  };
}

export function useCreateEntity() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewEntityInput) => apiClient.entities.create(input),
    onSuccess: (createdEntity) => {
      queryClient.setQueryData(queryKeys.entity(createdEntity.id), createdEntity);
      storeEntitySummary(queryClient, createdEntity);
    },
  });
}

/** A new, untitled entity of a type, opened straight away. Stories start active, everything else as a draft. */
export function useCreateUntitledEntity() {
  const projectId = useWorkspaceProjectId();
  const createEntity = useCreateEntity();
  const openEntity = useOpenEntity();

  return async function createUntitledEntity(typeDefinition: EntityTypeDefinition) {
    const isStory = typeDefinition.key === STORY;
    const createdEntity = await createEntity.mutateAsync({
      projectId,
      type: typeDefinition.key,
      name: `Untitled ${typeDefinition.label.toLowerCase()}`,
      status: isStory ? "active" : "draft",
    });
    requestTitleFocus(createdEntity.id);
    openEntity(createdEntity.id);
    return createdEntity;
  };
}
