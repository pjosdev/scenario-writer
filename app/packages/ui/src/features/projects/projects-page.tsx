import { Link, useNavigate } from "@tanstack/react-router";
import type { Project } from "@workspace/shared/api-types";
import { STORY_TYPE } from "@workspace/shared/model";
import { Button, buttonVariants } from "@workspace/ui/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui/components/ui/dropdown-menu";
import { Input } from "@workspace/ui/components/ui/input";
import { cn } from "@workspace/ui/lib/utils";
import { EllipsisIcon, LogOutIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { useState, type FormEvent } from "react";

import { usePlatform } from "../app/app-providers.tsx";
import { useSignOut } from "../auth/use-current-user.ts";
import { typeColorClasses } from "../types/type-styles.ts";
import { DeleteProjectDialog, RenameProjectDialog } from "./project-dialogs.tsx";
import { useCreateProject, useProjects } from "./use-projects.ts";

/** The home screen: every project, and a way to start a new one. */
export function ProjectsPage() {
  const projectsQuery = useProjects();
  const [isCreatingProject, setIsCreatingProject] = useState(false);

  return (
    <div className="min-h-dvh bg-sidebar">
      <ProjectsTopBar onNewProject={() => setIsCreatingProject(true)} />
      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
        <NewProjectForm isOpen={isCreatingProject} onCancel={() => setIsCreatingProject(false)} />
        <ProjectsList
          projects={projectsQuery.data}
          isLoading={projectsQuery.isPending}
          hasFailed={projectsQuery.isError}
        />
      </main>
    </div>
  );
}

function ProjectsTopBar({ onNewProject }: { onNewProject: () => void }) {
  const signOut = useSignOut();
  const platform = usePlatform();
  // Desktop: you drag the window by this bar. It's 48px tall so its contents line up with the traffic
  // lights (centred 24px down, see trafficLightPosition), and the title starts clear of them.
  let desktopClass = "";
  if (platform.kind === "desktop") {
    desktopClass = "h-12 py-0 pl-24 app-region-drag";
  }
  return (
    <header
      className={cn(
        "flex items-center justify-between border-b bg-background px-4 py-3",
        desktopClass,
      )}
    >
      <span className="text-base font-medium text-foreground">Scenario Writer</span>
      <div className="flex items-center gap-2 app-region-no-drag">
        <Button variant="outline" onClick={onNewProject}>
          New project
          <PlusIcon data-icon="inline-end" />
        </Button>
        <Link
          to="/settings/appearance"
          className={buttonVariants({ variant: "ghost", size: "icon" })}
          aria-label="Settings"
          title="Settings"
        >
          <SettingsIcon />
        </Link>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Sign out"
          title="Sign out"
          onClick={() => signOut.mutate()}
        >
          <LogOutIcon />
        </Button>
      </div>
    </header>
  );
}

function NewProjectForm({ isOpen, onCancel }: { isOpen: boolean; onCancel: () => void }) {
  const createProject = useCreateProject();
  const navigate = useNavigate();
  const [projectName, setProjectName] = useState("");

  if (!isOpen) {
    return null;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const createdProject = await createProject.mutateAsync(projectName.trim());
    // Straight into the new project.
    await navigate({ to: "/projects/$projectId", params: { projectId: createdProject.id } });
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-xl border bg-background p-4"
      onSubmit={(event) => void handleSubmit(event)}
    >
      <label htmlFor="new-project-name" className="text-xs font-medium text-muted-foreground">
        New project
      </label>
      <Input
        id="new-project-name"
        autoFocus
        placeholder="Project name, e.g. The Harbour"
        value={projectName}
        onChange={(event) => setProjectName(event.target.value)}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={createProject.isPending}>
          {createProject.isPending ? "Creating…" : "Create and open"}
        </Button>
      </div>
    </form>
  );
}

type ProjectsListProps = {
  projects: Project[] | undefined;
  isLoading: boolean;
  hasFailed: boolean;
};

function ProjectsList({ projects, isLoading, hasFailed }: ProjectsListProps) {
  if (hasFailed) {
    return <p className="text-sm text-destructive">Couldn't load projects.</p>;
  }
  if (isLoading || !projects) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (projects.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No projects yet. A project is one story world: its stories, and the characters, events and
        places they link to.
      </p>
    );
  }
  return (
    <section className="flex flex-col gap-3">
      <h1 className="px-2 text-xs font-medium text-muted-foreground">Projects</h1>
      <ul className="flex flex-col gap-1">
        {projects.map((project) => (
          <ProjectRow key={project.id} project={project} />
        ))}
      </ul>
    </section>
  );
}

function ProjectRow({ project }: { project: Project }) {
  return (
    <li className="group flex items-center gap-2 rounded-lg pr-2 hover:bg-neutral-200 dark:hover:bg-neutral-800">
      <Link
        to="/projects/$projectId"
        params={{ projectId: project.id }}
        className="flex min-w-0 flex-1 flex-col gap-2 p-3"
      >
        <span className="truncate text-sm text-foreground">{project.name}</span>
        <ProjectCounts project={project} />
      </Link>
      <ProjectMenu project={project} />
    </li>
  );
}

/** A coloured dot and a number for each type the project has entities of. */
function ProjectCounts({ project }: { project: Project }) {
  const allTypes = [STORY_TYPE, ...project.types];
  const typesWithEntities = allTypes.filter((typeDefinition) => {
    const entityCount = project.counts[typeDefinition.key] ?? 0;
    return entityCount > 0;
  });

  if (typesWithEntities.length === 0) {
    return <span className="text-xs text-muted-foreground">Empty</span>;
  }

  return (
    <span className="flex flex-wrap gap-3 text-xs text-muted-foreground">
      {typesWithEntities.map((typeDefinition) => {
        const entityCount = project.counts[typeDefinition.key] ?? 0;
        const colorClasses = typeColorClasses(typeDefinition.color);
        return (
          <span key={typeDefinition.key} className="flex items-center gap-1">
            <span className={`size-2 rounded-full ${colorClasses.dot}`} />
            {entityCount} {typeDefinition.plural.toLowerCase()}
          </span>
        );
      })}
    </span>
  );
}

function ProjectMenu({ project }: { project: Project }) {
  const [openDialog, setOpenDialog] = useState<"rename" | "delete" | null>(null);
  const isOwner = project.role === "owner";
  if (!isOwner) {
    return null;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`${project.name} menu`} />}
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setOpenDialog("rename")}>Rename</DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setOpenDialog("delete")}>
            Delete
          </DropdownMenuItem>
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
      />
    </>
  );
}
