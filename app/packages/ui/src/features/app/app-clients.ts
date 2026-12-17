// The TanStack Query cache and the API client, made once per app run. They're made outside React so the
// router can hold them too (route loaders fetch with them before a page shows), and handed to
// <AppProviders> for everything else.
import { QueryClient } from "@tanstack/react-query";

import { createApiClient, type ApiClient } from "../api/api-client.ts";
import { queryKeys } from "../api/query-keys.ts";
import type { Platform } from "../platform/platform.ts";

export type AppClients = {
  queryClient: QueryClient;
  apiClient: ApiClient;
};

/** What every route (and its loader) can reach: `createRootRouteWithContext<AppRouterContext>()`. */
export type AppRouterContext = {
  appClients: AppClients;
};

export function createAppClients(platform: Platform): AppClients {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // The person is usually the only one editing, so data stays fresh until we change it ourselves.
        staleTime: 30_000,
        retry: 1,
      },
    },
  });

  function showSignInScreen() {
    queryClient.setQueryData(queryKeys.currentUser, null);
  }
  const apiClient = createApiClient({ platform, onUnauthorized: showSignInScreen });

  return { queryClient, apiClient };
}
