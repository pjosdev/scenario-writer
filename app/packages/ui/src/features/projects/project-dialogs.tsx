import type { Project } from "@workspace/shared/api-types";
import { Button } from "@workspace/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog";
import { Input } from "@workspace/ui/components/ui/input";
import { useState, type FormEvent } from "react";

import { useDeleteProject, useRenameProject } from "./use-projects.ts";

/** Base UI reports every open/close; we only act on the close (Escape, clicking outside). */
function closeWhenDismissed(isNowOpen: boolean, onClose: () => void) {
  if (!isNowOpen) {
    onClose();
  }
}

type ProjectDialogProps = {
  project: Project;
  isOpen: boolean;
  onClose: () => void;
  /** Called after the project was deleted (the workspace leaves for the projects list). */
  onDeleted?: () => void;
};

export function RenameProjectDialog({ project, isOpen, onClose }: ProjectDialogProps) {
  const renameProject = useRenameProject();
  const [projectName, setProjectName] = useState(project.name);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = projectName.trim();
    const hasChanged = trimmedName !== "" && trimmedName !== project.name;
    if (hasChanged) {
      await renameProject.mutateAsync({ projectId: project.id, name: trimmedName });
    }
    onClose();
  }

  return (
    <Dialog open={isOpen} onOpenChange={(isNowOpen) => closeWhenDismissed(isNowOpen, onClose)}>
      <DialogContent>
        <form className="flex flex-col gap-4" onSubmit={(event) => void handleSubmit(event)}>
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            aria-label="Project name"
            value={projectName}
            onChange={(event) => setProjectName(event.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={renameProject.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteProjectDialog({ project, isOpen, onClose, onDeleted }: ProjectDialogProps) {
  const deleteProject = useDeleteProject();
  const entityCount = Object.values(project.counts).reduce(
    (total, countForType) => total + countForType,
    0,
  );

  async function handleDelete() {
    await deleteProject.mutateAsync(project.id);
    onClose();
    onDeleted?.();
  }

  return (
    <Dialog open={isOpen} onOpenChange={(isNowOpen) => closeWhenDismissed(isNowOpen, onClose)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete “{project.name}”?</DialogTitle>
          <DialogDescription>
            This deletes everything in it ({entityCount} items, plus their media). It can't be
            undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={deleteProject.isPending}
            onClick={() => void handleDelete()}
          >
            Delete project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
