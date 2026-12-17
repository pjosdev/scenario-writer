import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@workspace/shared/api-types";
import { STORY_TYPE, type EntityTypeDefinition } from "@workspace/shared/model";

import { queryKeys } from "../api/query-keys.ts";
import { useApiClient } from "../app/app-providers.tsx";

/** Every project the signed-in person is a member of, most recently edited first. */
export function useProjects() {
  const apiClient = useApiClient();
  return useQuery({
    queryKey: queryKeys.projects,
    queryFn: () => apiClient.projects.list(),
  });
}

/** One project from the projects list (undefined while loading, or when there's no such project). */
export function useProject(projectId: string) {
  const projectsQuery = useProjects();
  const projects = projectsQuery.data ?? [];
  const project = projects.find((candidate) => candidate.id === projectId);
  return { project, isLoading: projectsQuery.isPending };
}

/** Stories first, then the project's own types in sidebar order. */
export function useTypeDefinitions(projectId: string): EntityTypeDefinition[] {
  const { project } = useProject(projectId);
  const projectTypes = project?.types ?? [];
  return [STORY_TYPE, ...projectTypes];
}

export function useCreateProject() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => apiClient.projects.create(name),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.projects });
    },
  });
}

export function useRenameProject() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { projectId: string; name: string }) =>
      apiClient.projects.rename(input.projectId, input.name),
    onSuccess: (renamedProject) => {
      queryClient.setQueryData<Project[]>(queryKeys.projects, (projects) => {
        if (!projects) {
          return projects;
        }
        return projects.map((project) => {
          if (project.id !== renamedProject.id) {
            return project;
          }
          return { ...project, name: renamedProject.name };
        });
      });
    },
  });
}

export function useDeleteProject() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (projectId: string) => apiClient.projects.delete(projectId),
    onSuccess: (_result, deletedProjectId) => {
      queryClient.setQueryData<Project[]>(queryKeys.projects, (projects) => {
        if (!projects) {
          return projects;
        }
        return projects.filter((project) => project.id !== deletedProjectId);
      });
    },
  });
}
