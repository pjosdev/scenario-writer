import { createFileRoute } from "@tanstack/react-router";
import { AppearanceSettingsPage } from "@workspace/ui/features/settings/appearance-settings-page.tsx";

export const Route = createFileRoute("/settings/appearance")({ component: AppearanceSettingsPage });
