import { createFileRoute } from "@tanstack/react-router";
import { AgentAccessSettingsPage } from "@workspace/ui/features/settings/agent-access-settings-page.tsx";

export const Route = createFileRoute("/settings/agents")({ component: AgentAccessSettingsPage });
