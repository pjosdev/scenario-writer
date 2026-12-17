import { Link, useNavigate } from "@tanstack/react-router";
import type { Project } from "@workspace/shared/api-types";
import { Button } from "@workspace/ui/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/ui/dropdown-menu";
import { Input } from "@workspace/ui/components/ui/input";
import { cn } from "@workspace/ui/lib/utils";
import { ChevronLeftIcon, EllipsisIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { usePlatform } from "../app/app-providers.tsx";
import { useSignOut } from "../auth/use-current-user.ts";
import { DeleteProjectDialog, RenameProjectDialog } from "../projects/project-dialogs.tsx";
import { useProject } from "../projects/use-projects.ts";
import { TypesDialog, type TypesDialogMode } from "../types/types-dialog.tsx";
import { useSidebarDrawer, useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import { SidebarTypeSections } from "./sidebar-type-sections.tsx";

/** The left pane: back to Projects, the project's name and menu, Filter, a section per type. */
export function Sidebar() {
  const [filterText, setFilterText] = useState("");
  const [typesDialogMode, setTypesDialogMode] = useState<TypesDialogMode | null>(null);
  const sidebarDrawer = useSidebarDrawer();
  // Phones: a drawer that slides in from the left. Wider screens: always there.
  const drawerClass = sidebarDrawer.isOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full";

  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col border-r bg-sidebar transition-transform lg:static lg:translate-x-0 lg:shadow-none",
        drawerClass,
      )}
    >
      <WindowControlsSpace />
      {/* Keeps the list's scrollbar space too, so the filter lines up with the rows below it. */}
      <div className="flex scrollbar-subtle flex-col gap-4 overflow-hidden pt-4 pr-2.5 pb-1 pl-4">
        <div className="flex items-center justify-between">
          <BackToProjectsLink />
          <CloseDrawerButton onClose={sidebarDrawer.close} />
        </div>
        <ProjectNameRow />
        <FilterInput filterText={filterText} onFilterTextChange={setFilterText} />
      </div>
      <div className="mt-4 scrollbar-subtle min-h-0 flex-1 overflow-y-auto pt-4 pb-6">
        <SidebarTypeSections filterText={filterText} />
      </div>
      <SidebarFooter
        onEditTypes={() => setTypesDialogMode("edit")}
        onAddType={() => setTypesDialogMode("add")}
      />
      <TypesDialog mode={typesDialogMode} onClose={() => setTypesDialogMode(null)} />
    </aside>
  );
}

/** On the desktop app the window's traffic lights sit in the top of a sidebar, and you drag the window by it. */
export function WindowControlsSpace() {
  const platform = usePlatform();
  if (platform.kind !== "desktop") {
    return null;
  }
  return <div className="h-8 shrink-0 app-region-drag" />;
}

function CloseDrawerButton({ onClose }: { onClose: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className="text-muted-foreground hover:bg-sidebar-accent lg:hidden"
      aria-label="Close sidebar"
      onClick={onClose}
    >
      <XIcon className="size-4" />
    </Button>
  );
}

export function BackToProjectsLink() {
  return (
    <Link
      to="/"
      className="flex w-fit items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
    >
      <ChevronLeftIcon className="size-3.5" />
      Projects
    </Link>
  );
}

function ProjectNameRow() {
  const projectId = useWorkspaceProjectId();
  const { project } = useProject(projectId);
  const projectName = project?.name ?? "…";

  return (
    <div className="flex items-center justify-between gap-2">
      <span className="truncate text-base font-medium text-foreground" title={projectName}>
        {projectName}
      </span>
      <ProjectMenu project={project} />
    </div>
  );
}

function ProjectMenu({ project }: { project: Project | undefined }) {
  const navigate = useNavigate();
  const signOut = useSignOut();
  const [openDialog, setOpenDialog] = useState<"rename" | "delete" | null>(null);

  if (!project) {
    return null;
  }
  const isOwner = project.role === "owner";

  function goToProjects() {
    void navigate({ to: "/" });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground hover:bg-sidebar-accent"
              aria-label="Project menu"
            />
          }
        >
          <EllipsisIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <ProjectMenuOwnerItems
            isOwner={isOwner}
            onRename={() => setOpenDialog("rename")}
            onDelete={() => setOpenDialog("delete")}
          />
          <DropdownMenuItem onClick={() => signOut.mutate()}>Sign out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameProjectDialog
        project={project}
        isOpen={openDialog === "rename"}
        onClose={() => setOpenDialog(null)}
      />
      <DeleteProjectDialog
        project={project}
        isOpen={openDialog === "delete"}
        onClose={() => setOpenDialog(null)}
        onDeleted={goToProjects}
      />
    </>
  );
}

/** Only the project's owner can rename or delete it. */
function ProjectMenuOwnerItems({
  isOwner,
  onRename,
  onDelete,
}: {
  isOwner: boolean;
  onRename: () => void;
  onDelete: () => void;
}) {
  if (!isOwner) {
    return null;
  }
  return (
    <>
      <DropdownMenuItem onClick={onRename}>Rename project</DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onClick={onDelete}>
        Delete project
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  );
}

function FilterInput({
  filterText,
  onFilterTextChange,
}: {
  filterText: string;
  onFilterTextChange: (filterText: string) => void;
}) {
  return (
    <Input
      type="search"
      placeholder="Filter"
      aria-label="Filter"
      className="h-9 rounded-lg bg-background px-3 text-sm shadow-none focus-visible:border-border focus-visible:ring-3 focus-visible:ring-violet-300"
      value={filterText}
      onChange={(event) => onFilterTextChange(event.target.value)}
    />
  );
}

function SidebarFooter({
  onEditTypes,
  onAddType,
}: {
  onEditTypes: () => void;
  onAddType: () => void;
}) {
  return (
    <div className="flex items-start justify-between border-t bg-background p-2 shadow-lg">
      <Button
        variant="ghost"
        className="h-8 px-3 text-xs text-muted-foreground"
        onClick={onEditTypes}
      >
        Edit Types
      </Button>
      <Button
        variant="outline"
        className="h-8 gap-1.5 border-neutral-300 pr-2 pl-3 text-neutral-900 shadow-sm hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-100 dark:hover:bg-neutral-800"
        onClick={onAddType}
      >
        Add Type
        <PlusIcon className="size-4" />
      </Button>
    </div>
  );
}
