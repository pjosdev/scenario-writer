import { QueryClientProvider } from "@tanstack/react-query";
import { createContext, useContext, type ReactNode } from "react";

import type { ApiClient } from "../api/api-client.ts";
import type { Platform } from "../platform/platform.ts";
import type { AppClients } from "./app-clients.ts";

const PlatformContext = createContext<Platform | null>(null);
const ApiClientContext = createContext<ApiClient | null>(null);

type AppProvidersProps = {
  platform: Platform;
  /** From createAppClients, the same ones the router's loaders use. */
  appClients: AppClients;
  children: ReactNode;
};

/** Wraps the whole UI: the app's Platform, the API client built on it, and the TanStack Query cache. */
export function AppProviders({ platform, appClients, children }: AppProvidersProps) {
  return (
    <PlatformContext value={platform}>
      <ApiClientContext value={appClients.apiClient}>
        <QueryClientProvider client={appClients.queryClient}>{children}</QueryClientProvider>
      </ApiClientContext>
    </PlatformContext>
  );
}

export function usePlatform() {
  const platform = useContext(PlatformContext);
  if (!platform) {
    throw new Error("usePlatform needs <AppProviders> around it");
  }
  return platform;
}

export function useApiClient() {
  const apiClient = useContext(ApiClientContext);
  if (!apiClient) {
    throw new Error("useApiClient needs <AppProviders> around it");
  }
  return apiClient;
}
