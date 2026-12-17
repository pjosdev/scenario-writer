import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "../api/query-keys.ts";
import { useApiClient } from "../app/app-providers.tsx";

/** The signed-in person's agent tokens, newest first. */
export function useApiTokens() {
  const apiClient = useApiClient();
  return useQuery({ queryKey: queryKeys.apiTokens, queryFn: () => apiClient.tokens.list() });
}

export function useCreateApiToken() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ name, canWrite }: { name: string; canWrite: boolean }) =>
      apiClient.tokens.create(name, canWrite),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.apiTokens }),
  });
}

export function useRevokeApiToken() {
  const apiClient = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (tokenId: string) => apiClient.tokens.revoke(tokenId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.apiTokens }),
  });
}
