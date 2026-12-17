import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Entity, EntityStatus } from "@workspace/shared/api-types";

import type { ApiClient } from "../api/api-client.ts";
import { queryKeys } from "../api/query-keys.ts";
import type { AppClients } from "../app/app-clients.ts";
import { useApiClient } from "../app/app-providers.tsx";
import { storeEntitySummary } from "./use-project-entities.ts";

function entityQueryOptions(apiClient: ApiClient, entityId: string) {
  return queryOptions({
    queryKey: queryKeys.entity(entityId),
    queryFn: () => apiClient.entities.get(entityId),
  });
}

/**
 * The open-entity route's loader. It always fetches the entity fresh, because the editor reads the text
 * once when it mounts and must not start from an old copy. Meanwhile the router keeps the previous page
 * on screen (and shows Loading only if it takes a while), so opening an entity doesn't flash.
 * Hover preloads skip it: the click fetches again anyway.
 */
export async function loadEntityForEditor(
  appClients: AppClients,
  entityId: string,
  isPreload: boolean,
) {
  if (isPreload) {
    return;
  }
  await appClients.queryClient.fetchQuery({
    ...entityQueryOptions(appClients.apiClient, entityId),
    staleTime: 0,
  });
}

/** A whole entity: body and links. The route's loader has just fetched it (see loadEntityForEditor). */
export function useEntity(entityId: string) {
  const apiClient = useApiClient();
  return useQuery({
    ...entityQueryOptions(apiClient, entityId),
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
}

/** Switch an entity between draft and active. */
export function useSetEntityStatus() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { entityId: string; status: EntityStatus }) =>
      apiClient.entities.update(input.entityId, { status: input.status }),
    onSuccess: (savedEntity) => {
      queryClient.setQueryData<Entity>(queryKeys.entity(savedEntity.id), (cachedEntity) => {
        if (!cachedEntity) {
          return savedEntity;
        }
        return { ...cachedEntity, status: savedEntity.status };
      });
      storeEntitySummary(queryClient, savedEntity);
    },
  });
}
