import { createFileRoute, Outlet } from "@tanstack/react-router";
import { WorkspaceLayout } from "@workspace/ui/features/workspace/workspace-layout.tsx";

export const Route = createFileRoute("/projects/$projectId")({ component: ProjectWorkspace });

function ProjectWorkspace() {
  // Not compiled: React Compiler would cache the <Outlet /> element, and TanStack Router's Outlet only
  // swaps to a new child route when its parent re-renders (opening an entity left the old page up).
  "use no memo";
  const { projectId } = Route.useParams();
  return (
    <WorkspaceLayout projectId={projectId}>
      <Outlet />
    </WorkspaceLayout>
  );
}
