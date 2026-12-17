import { createFileRoute } from "@tanstack/react-router";
import { NoEntityOpen } from "@workspace/ui/features/workspace/workspace-layout.tsx";

export const Route = createFileRoute("/projects/$projectId/")({ component: NoEntityOpen });
