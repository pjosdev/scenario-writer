import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { queryKeys } from "../api/query-keys.ts";
import { useApiClient, usePlatform } from "../app/app-providers.tsx";

/** The signed-in user (null when nobody is signed in). Any 401 from the API sets it back to null. */
export function useCurrentUser() {
  const apiClient = useApiClient();
  return useQuery({
    queryKey: queryKeys.currentUser,
    queryFn: () => apiClient.auth.currentUser(),
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** Sign in, then load who signed in (which swaps the sign-in screen for the app). */
export function useSignIn() {
  const platform = usePlatform();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (credentials: { email: string; password: string; register?: boolean }) => {
      if (credentials.register) {
        const result = await platform.requestApi("/api/auth/register", {
          method: "POST",
          jsonBody: credentials,
        });
        if (!result.ok)
          return {
            isSignedIn: false as const,
            errorMessage: ((await result.json()) as { error: string }).error,
          };
      }
      return platform.signIn(credentials.email, credentials.password);
    },
    onSuccess: async (signInResult) => {
      if (signInResult.isSignedIn) {
        await queryClient.invalidateQueries({ queryKey: queryKeys.currentUser });
      }
    },
  });
}

/** Sign out and forget everything loaded for this person. */
export function useSignOut() {
  const platform = usePlatform();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => platform.signOut(),
    onSuccess: () => {
      // Show the sign-in screen first, then forget the rest. (queryClient.clear() would also drop the
      // current-user query the sign-in gate is watching, and the gate would never see it change.)
      queryClient.setQueryData(queryKeys.currentUser, null);
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== queryKeys.currentUser[0],
      });
    },
  });
}
