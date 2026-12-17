import { createContext, useContext, useState, type ReactNode } from "react";

const WorkspaceProjectIdContext = createContext<string | null>(null);

type SidebarDrawer = {
  /** Phones and small tablets: the sidebar slides in over the editor. Always shown on wider screens. */
  isOpen: boolean;
  open: () => void;
  close: () => void;
};

const SidebarDrawerContext = createContext<SidebarDrawer | null>(null);

/** Tells everything inside the workspace (sidebar, editor, chips) which project is open. */
export function WorkspaceProvider({
  projectId,
  children,
}: {
  projectId: string;
  children: ReactNode;
}) {
  const [isSidebarDrawerOpen, setIsSidebarDrawerOpen] = useState(false);
  const sidebarDrawer: SidebarDrawer = {
    isOpen: isSidebarDrawerOpen,
    open: () => setIsSidebarDrawerOpen(true),
    close: () => setIsSidebarDrawerOpen(false),
  };

  return (
    <WorkspaceProjectIdContext value={projectId}>
      <SidebarDrawerContext value={sidebarDrawer}>{children}</SidebarDrawerContext>
    </WorkspaceProjectIdContext>
  );
}

/** The id of the open project. */
export function useWorkspaceProjectId() {
  const projectId = useContext(WorkspaceProjectIdContext);
  if (!projectId) {
    throw new Error("useWorkspaceProjectId needs <WorkspaceProvider> around it");
  }
  return projectId;
}

/** Open and close the sidebar on phones. */
export function useSidebarDrawer() {
  const sidebarDrawer = useContext(SidebarDrawerContext);
  if (!sidebarDrawer) {
    throw new Error("useSidebarDrawer needs <WorkspaceProvider> around it");
  }
  return sidebarDrawer;
}
