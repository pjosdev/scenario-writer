import { createFileRoute } from "@tanstack/react-router";
import { ShortcutSettingsPage } from "@workspace/ui/features/settings/shortcut-settings-page.tsx";

export const Route = createFileRoute("/settings/shortcuts")({ component: ShortcutSettingsPage });
