import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { Project } from "@workspace/shared/api-types";
import type { EntityTypeDefinition } from "@workspace/shared/model";

import type { TypeChanges } from "../api/api-client.ts";
import { queryKeys } from "../api/query-keys.ts";
import { useApiClient } from "../app/app-providers.tsx";

// Entity types live inside each project in the projects list (Project.types), so every change here
// rewrites that list in the cache. Edits show straight away and are put back if the server says no.

type TypesUpdater = (types: EntityTypeDefinition[]) => EntityTypeDefinition[];

/** Rewrite one project's types in the projects list. */
function updateProjectTypes(
  queryClient: QueryClient,
  projectId: string,
  updateTypes: TypesUpdater,
) {
  queryClient.setQueryData<Project[]>(queryKeys.projects, (projects) => {
    if (!projects) {
      return projects;
    }
    return projects.map((project) => {
      if (project.id !== projectId) {
        return project;
      }
      return { ...project, types: updateTypes(project.types) };
    });
  });
}

/** One project's types as they are in the cache right now (to put back after a failed change). */
function readProjectTypes(queryClient: QueryClient, projectId: string) {
  const projects = queryClient.getQueryData<Project[]>(queryKeys.projects) ?? [];
  const project = projects.find((candidate) => candidate.id === projectId);
  return project?.types ?? [];
}

function replaceType(types: EntityTypeDefinition[], replacement: EntityTypeDefinition) {
  return types.map((typeDefinition) => {
    if (typeDefinition.key === replacement.key) {
      return replacement;
    }
    return typeDefinition;
  });
}

export function useCreateType(projectId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: TypeChanges) => apiClient.types.create(projectId, changes),
    onSuccess: (createdType) => {
      updateProjectTypes(queryClient, projectId, (types) => [...types, createdType]);
    },
  });
}

type UpdateTypeInput = { typeKey: string; changes: TypeChanges };

export function useUpdateType(projectId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateTypeInput) =>
      apiClient.types.update(projectId, input.typeKey, input.changes),
    onMutate: (input) => {
      const typesBeforeChange = readProjectTypes(queryClient, projectId);
      updateProjectTypes(queryClient, projectId, (types) =>
        types.map((typeDefinition) => {
          if (typeDefinition.key !== input.typeKey) {
            return typeDefinition;
          }
          return { ...typeDefinition, ...input.changes };
        }),
      );
      return { typesBeforeChange };
    },
    onError: (_error, _input, context) => {
      if (context) {
        updateProjectTypes(queryClient, projectId, () => context.typesBeforeChange);
      }
    },
    onSuccess: (savedType) => {
      updateProjectTypes(queryClient, projectId, (types) => replaceType(types, savedType));
    },
  });
}

export function useReorderTypes(projectId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (typeKeysInOrder: string[]) => apiClient.types.reorder(projectId, typeKeysInOrder),
    onMutate: (typeKeysInOrder) => {
      const typesBeforeChange = readProjectTypes(queryClient, projectId);
      updateProjectTypes(queryClient, projectId, (types) => {
        const reorderedTypes: EntityTypeDefinition[] = [];
        typeKeysInOrder.forEach((typeKey, sortPosition) => {
          const typeDefinition = types.find((candidate) => candidate.key === typeKey);
          if (typeDefinition) {
            reorderedTypes.push({ ...typeDefinition, sort: sortPosition });
          }
        });
        return reorderedTypes;
      });
      return { typesBeforeChange };
    },
    onError: (_error, _typeKeysInOrder, context) => {
      if (context) {
        updateProjectTypes(queryClient, projectId, () => context.typesBeforeChange);
      }
    },
    onSuccess: (savedTypes) => {
      const typesInSortOrder = savedTypes.toSorted((first, second) => first.sort - second.sort);
      updateProjectTypes(queryClient, projectId, () => typesInSortOrder);
    },
  });
}

export function useDeleteType(projectId: string) {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (typeKey: string) => apiClient.types.delete(projectId, typeKey),
    onSuccess: (_result, deletedTypeKey) => {
      updateProjectTypes(queryClient, projectId, (types) =>
        types.filter((typeDefinition) => typeDefinition.key !== deletedTypeKey),
      );
    },
  });
}
