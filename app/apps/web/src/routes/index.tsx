import { createFileRoute } from "@tanstack/react-router";
import { ProjectsPage } from "@workspace/ui/features/projects/projects-page.tsx";

export const Route = createFileRoute("/")({ component: ProjectsPage });
