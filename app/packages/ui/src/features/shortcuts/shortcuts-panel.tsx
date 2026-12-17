import { Link } from "@tanstack/react-router";

import { useProject } from "../projects/use-projects.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import { findHotkeyLetter, modifierKeyLabel, typeHotkeys } from "./entity-hotkeys.ts";
import { useShortcutLetters } from "./use-shortcut-letters.ts";

type ShortcutRow = { label: string; keys: string[] };

/** The bottom of the inspector: what each shortcut does in the editor. */
export function ShortcutsPanel() {
  const projectId = useWorkspaceProjectId();
  const { project } = useProject(projectId);
  const projectTypes = project?.types ?? [];
  const shortcutLetters = useShortcutLetters();
  const modifierKey = modifierKeyLabel();

  const mentionRow: ShortcutRow = { label: "Mention", keys: ["@"] };
  const newEntityRows: ShortcutRow[] = typeHotkeys(projectTypes, shortcutLetters).map((hotkey) => ({
    label: `New ${hotkey.typeDefinition.label}`,
    keys: [modifierKey, "Alt", hotkey.letter],
  }));
  const findRow: ShortcutRow = {
    label: "Find",
    keys: [modifierKey, "Alt", findHotkeyLetter(shortcutLetters)],
  };
  const rows = [mentionRow, ...newEntityRows, findRow];

  return (
    <section className="flex flex-col gap-6 border-t p-4">
      <ShortcutsHeader />
      <ul className="flex flex-col gap-1.5">
        {rows.map((row) => (
          <ShortcutRowView key={row.label} row={row} />
        ))}
      </ul>
    </section>
  );
}

/** Edit Shortcuts opens Settings > Keyboard shortcuts. */
function ShortcutsHeader() {
  return (
    <div className="flex items-center justify-between">
      <h2 className="text-xs font-medium text-muted-foreground">Shortcuts</h2>
      <Link
        to="/settings/shortcuts"
        className="rounded-md border bg-background p-1.5 text-xs font-medium text-neutral-600 shadow-2xs hover:bg-muted dark:text-neutral-300"
      >
        Edit Shortcuts
      </Link>
    </div>
  );
}

function ShortcutRowView({ row }: { row: ShortcutRow }) {
  return (
    <li className="flex items-center justify-between">
      <span className="text-xs text-neutral-900 dark:text-neutral-100">{row.label}</span>
      <span className="flex items-center gap-0.5">
        {row.keys.map((keyLabel) => (
          <kbd
            key={keyLabel}
            className="flex h-5 min-w-5 items-center justify-center rounded-md bg-sidebar-accent px-1.5 font-sans text-xs text-neutral-800 dark:text-neutral-200"
          >
            {keyLabel}
          </kbd>
        ))}
      </span>
    </li>
  );
}
