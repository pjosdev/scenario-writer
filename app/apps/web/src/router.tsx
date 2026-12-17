import { createRouter } from "@tanstack/react-router";
import { createAppClients } from "@workspace/ui/features/app/app-clients.ts";

import { routeTree } from "./routeTree.gen";
import { webPlatform } from "./web-platform";

// Server rendering is switched off in src/start.ts (defaultSsr: false).
export function getRouter() {
  const router = createRouter({
    routeTree,
    context: { appClients: createAppClients(webPlatform) },
    defaultPreload: "intent",
    scrollRestoration: true,
  });
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
