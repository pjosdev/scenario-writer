import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { AppRouterContext } from "@workspace/ui/features/app/app-clients.ts";
import { AppProviders } from "@workspace/ui/features/app/app-providers.tsx";
import { AuthGate } from "@workspace/ui/features/auth/auth-gate.tsx";
import { THEME_BOOT_SCRIPT } from "@workspace/ui/features/theme/theme-boot-script.ts";
import { LIGHT_THEME_COLOR } from "@workspace/ui/features/theme/theme-preference.ts";
import type { ReactNode } from "react";

import { webPlatform } from "../web-platform";

import globalStylesUrl from "@workspace/ui/globals.css?url";

export const Route = createRootRouteWithContext<AppRouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Scenario Writer" },
    ],
    links: [
      { rel: "stylesheet", href: globalStylesUrl },
      // Installable on phones (Android: Chrome's "Install app"), with its own icon. See public/.
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootDocument,
  component: RootLayout,
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* The phone's status bar colour. Before the boot script, which sets it for the dark theme. */}
        <meta name="theme-color" content={LIGHT_THEME_COLOR} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootLayout() {
  // Not compiled: React Compiler would cache the <Outlet /> element, and TanStack Router's Outlet only
  // swaps to a new child route when its parent re-renders (opening an entity left the old page up).
  "use no memo";
  const { appClients } = Route.useRouteContext();
  return (
    <AppProviders platform={webPlatform} appClients={appClients}>
      <AuthGate>
        <Outlet />
      </AuthGate>
    </AppProviders>
  );
}
