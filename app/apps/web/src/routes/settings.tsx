import { createFileRoute, Outlet } from "@tanstack/react-router";
import { SettingsLayout } from "@workspace/ui/features/settings/settings-layout.tsx";

export const Route = createFileRoute("/settings")({ component: Settings });

function Settings() {
  // Not compiled: React Compiler would cache the <Outlet /> element, and TanStack Router's Outlet only
  // swaps to a new child route when its parent re-renders.
  "use no memo";
  return (
    <SettingsLayout>
      <Outlet />
    </SettingsLayout>
  );
}
