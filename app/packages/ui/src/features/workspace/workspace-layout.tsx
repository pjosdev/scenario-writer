import { MenuIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Sidebar } from "../sidebar/sidebar.tsx";
import { useSidebarDrawer, WorkspaceProvider } from "./workspace-context.tsx";

type WorkspaceLayoutProps = {
  projectId: string;
  /** The open entity (editor and inspector), or the "nothing open" state. */
  children: ReactNode;
};

/** A project's workspace: the sidebar on the left, the open entity filling the rest. */
export function WorkspaceLayout({ projectId, children }: WorkspaceLayoutProps) {
  return (
    <WorkspaceProvider projectId={projectId}>
      <div className="flex h-dvh overflow-hidden bg-background">
        <Sidebar />
        <SidebarDrawerScrim />
        <main className="flex min-w-0 flex-1">{children}</main>
      </div>
    </WorkspaceProvider>
  );
}

/** Phones: the dimmed editor behind the open sidebar. Tapping it closes the sidebar. */
function SidebarDrawerScrim() {
  const sidebarDrawer = useSidebarDrawer();
  if (!sidebarDrawer.isOpen) {
    return null;
  }
  return (
    <div
      className="fixed inset-0 z-40 bg-black/35 lg:hidden"
      aria-hidden
      onClick={sidebarDrawer.close}
    />
  );
}

/** The workspace with nothing open. */
export function NoEntityOpen() {
  const sidebarDrawer = useSidebarDrawer();
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center text-sm text-muted-foreground">
      Open something from the sidebar, or start a new story.
      <button
        type="button"
        className="flex items-center gap-2 rounded-lg border px-3 py-2 font-medium text-foreground hover:bg-muted lg:hidden"
        onClick={sidebarDrawer.open}
      >
        <MenuIcon className="size-4" />
        Show sidebar
      </button>
    </div>
  );
}
