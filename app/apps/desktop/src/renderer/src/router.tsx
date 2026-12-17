import {
  createHashHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { createAppClients, type AppRouterContext } from "@workspace/ui/features/app/app-clients.ts";
import { AppProviders } from "@workspace/ui/features/app/app-providers.tsx";
import { AuthGate } from "@workspace/ui/features/auth/auth-gate.tsx";
import {
  EntityLoadFailed,
  EntityLoading,
  EntityPage,
} from "@workspace/ui/features/editor/entity-page.tsx";
import { loadEntityForEditor } from "@workspace/ui/features/entities/use-entity.ts";
import { ProjectsPage } from "@workspace/ui/features/projects/projects-page.tsx";
import { AgentAccessSettingsPage } from "@workspace/ui/features/settings/agent-access-settings-page.tsx";
import { AppearanceSettingsPage } from "@workspace/ui/features/settings/appearance-settings-page.tsx";
import { SettingsLayout } from "@workspace/ui/features/settings/settings-layout.tsx";
import { ShortcutSettingsPage } from "@workspace/ui/features/settings/shortcut-settings-page.tsx";
import {
  NoEntityOpen,
  WorkspaceLayout,
} from "@workspace/ui/features/workspace/workspace-layout.tsx";

import { desktopPlatform } from "./desktop-platform";

// The desktop app loads its page from a file, so routes live in the URL hash (#/...).
// The same routes as the web app (apps/web/src/routes), with the same pages from packages/ui.

const rootRoute = createRootRouteWithContext<AppRouterContext>()({ component: DesktopRoot });

const projectsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: ProjectsPage,
});

const projectWorkspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/projects/$projectId",
  component: ProjectWorkspace,
});

const noEntityOpenRoute = createRoute({
  getParentRoute: () => projectWorkspaceRoute,
  path: "/",
  component: NoEntityOpen,
});

const openEntityRoute = createRoute({
  getParentRoute: () => projectWorkspaceRoute,
  path: "/entities/$entityId",
  loader: ({ context, params, preload }) =>
    loadEntityForEditor(context.appClients, params.entityId, preload),
  pendingComponent: EntityLoading,
  errorComponent: EntityLoadFailed,
  component: OpenEntity,
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: Settings,
});

// Settings opens on its first section.
const settingsIndexRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/settings/appearance" });
  },
});

const appearanceSettingsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/appearance",
  component: AppearanceSettingsPage,
});

const shortcutSettingsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/shortcuts",
  component: ShortcutSettingsPage,
});

const agentAccessSettingsRoute = createRoute({
  getParentRoute: () => settingsRoute,
  path: "/agents",
  component: AgentAccessSettingsPage,
});

const routeTree = rootRoute.addChildren([
  projectsRoute,
  projectWorkspaceRoute.addChildren([noEntityOpenRoute, openEntityRoute]),
  settingsRoute.addChildren([
    settingsIndexRoute,
    appearanceSettingsRoute,
    shortcutSettingsRoute,
    agentAccessSettingsRoute,
  ]),
]);

export const router = createRouter({
  routeTree,
  context: { appClients: createAppClients(desktopPlatform) },
  history: createHashHistory(),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// The components that render an <Outlet /> aren't compiled: React Compiler would cache the Outlet element,
// and TanStack Router's Outlet only swaps to a new child route when its parent re-renders.

function DesktopRoot() {
  "use no memo";
  const { appClients } = rootRoute.useRouteContext();
  return (
    <AppProviders platform={desktopPlatform} appClients={appClients}>
      <AuthGate>
        <Outlet />
      </AuthGate>
    </AppProviders>
  );
}

function ProjectWorkspace() {
  "use no memo";
  const { projectId } = projectWorkspaceRoute.useParams();
  return (
    <WorkspaceLayout projectId={projectId}>
      <Outlet />
    </WorkspaceLayout>
  );
}

function Settings() {
  "use no memo";
  return (
    <SettingsLayout>
      <Outlet />
    </SettingsLayout>
  );
}

function OpenEntity() {
  const { entityId } = openEntityRoute.useParams();
  return <EntityPage key={entityId} entityId={entityId} />;
}
