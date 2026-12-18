import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { EntitySummary, Media } from "@workspace/shared/api-types";
import { findUploadProblem } from "@workspace/shared/upload-limits";

import { ApiError } from "../api/api-client.ts";
import { queryKeys } from "../api/query-keys.ts";
import { useApiClient } from "../app/app-providers.tsx";
import { storeEntitySummary, useEntitySummary } from "../entities/use-project-entities.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";

/** What kind of file a mime type is, for picking a thumbnail and a player. */
export type MediaKind = "image" | "video" | "audio" | "file";

export function mediaKindOf(mime: string): MediaKind {
  if (mime.startsWith("image/")) {
    return "image";
  }
  if (mime.startsWith("video/")) {
    return "video";
  }
  if (mime.startsWith("audio/")) {
    return "audio";
  }
  return "file";
}

/** The files uploaded to an entity, oldest first. */
export function useEntityMedia(entityId: string) {
  const apiClient = useApiClient();
  return useQuery({
    queryKey: queryKeys.entityMedia(entityId),
    queryFn: () => apiClient.media.listForEntity(entityId),
  });
}

/** HTTP 413: the upload is too big. The server answers this, and the app says it itself before sending. */
export const PAYLOAD_TOO_LARGE_STATUS = 413;

/**
 * Upload files to an entity. The first image becomes its cover if it has none (the server decides).
 * All of the files are saved or none of them: a set that is too big is refused before anything is sent.
 */
export function useUploadMedia(entityId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const projectId = useWorkspaceProjectId();
  return useMutation({
    mutationFn: async (files: File[]): Promise<Media[]> => {
      const uploadProblem = findUploadProblem(files);
      if (uploadProblem) {
        throw new ApiError(PAYLOAD_TOO_LARGE_STATUS, uploadProblem);
      }
      const uploadResult = await apiClient.media.upload(entityId, files);
      storeListedCover(queryClient, projectId, entityId, uploadResult.coverId);
      return uploadResult.media;
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.entityMedia(entityId) });
    },
  });
}

/** Delete one uploaded file. If it was the cover, the server picks another (or none). */
export function useDeleteMedia(entityId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const projectId = useWorkspaceProjectId();
  return useMutation({
    mutationFn: async (mediaId: string) => {
      const deleteResult = await apiClient.media.delete(mediaId);
      storeListedCover(queryClient, projectId, entityId, deleteResult.coverId);
      return deleteResult;
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.entityMedia(entityId) });
    },
  });
}

/** Make an image the entity's cover (its portrait), or clear the cover with null. */
export function useSetCover(entityId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  const projectId = useWorkspaceProjectId();
  return useMutation({
    mutationFn: async (coverId: string | null) => {
      // Show it straight away; the request only confirms it.
      storeListedCover(queryClient, projectId, entityId, coverId);
      return apiClient.entities.update(entityId, { coverId });
    },
  });
}

/** The entity's cover lives on its summary in the project list (the editor header reads it there). */
export function useEntityCoverId(entityId: string) {
  const { entity } = useEntitySummary(entityId);
  return entity?.coverId ?? null;
}

function storeListedCover(
  queryClient: QueryClient,
  projectId: string,
  entityId: string,
  coverId: string | null,
) {
  const listedEntities = queryClient.getQueryData<EntitySummary[]>(
    queryKeys.projectEntities(projectId),
  );
  const listedEntity = listedEntities?.find((candidate) => candidate.id === entityId);
  if (!listedEntity) {
    return;
  }
  if (listedEntity.coverId === coverId) {
    return;
  }
  storeEntitySummary(queryClient, { ...listedEntity, coverId });
}
