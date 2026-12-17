import type { EntityTypeDefinition } from "@workspace/shared/model";
import type { ShortcutLetters } from "@workspace/shared/shortcuts";
import { useEffect, useEffectEvent, type RefObject } from "react";

import { usePlatform } from "../app/app-providers.tsx";
import type { EntityBodyEditorHandle } from "../editor/entity-body-editor.tsx";
import type { AppMenuShortcut } from "../platform/platform.ts";
import { useProject } from "../projects/use-projects.ts";
import { useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import { captureIntentForLetter, findHotkeyLetter, typeHotkeys } from "./entity-hotkeys.ts";
import { useShortcutLetters } from "./use-shortcut-letters.ts";

/**
 * Desktop only: while an entity is open, its project's shortcuts (the Shortcuts panel's list) are in the
 * native menu as real accelerators, and choosing one opens the capture popover in the editor.
 * The menu gets those keys before the page does, so on desktop this is what runs them.
 */
export function useAppMenuShortcuts(bodyEditor: RefObject<EntityBodyEditorHandle | null>) {
  const appMenu = usePlatform().appMenu;
  const projectId = useWorkspaceProjectId();
  const { project } = useProject(projectId);
  const projectTypes = project?.types ?? [];
  const shortcutLetters = useShortcutLetters();
  const menuShortcuts = appMenuShortcuts(projectTypes, shortcutLetters);

  useEffect(() => {
    if (!appMenu) {
      return;
    }
    appMenu.setShortcuts(menuShortcuts);
    return () => {
      appMenu.setShortcuts([]);
    };
  }, [appMenu, menuShortcuts]);

  const runShortcut = useEffectEvent((letter: string) => {
    const intent = captureIntentForLetter(letter, projectTypes, shortcutLetters);
    if (!intent) {
      return;
    }
    bodyEditor.current?.openCapture(intent);
  });

  useEffect(() => {
    if (!appMenu) {
      return;
    }
    const stopListening = appMenu.onShortcut((letter) => runShortcut(letter));
    return stopListening;
  }, [appMenu]);
}

/** "New <Type>" for each type's letter, then Find. */
function appMenuShortcuts(
  projectTypes: EntityTypeDefinition[],
  shortcutLetters: ShortcutLetters,
): AppMenuShortcut[] {
  const newEntityShortcuts = typeHotkeys(projectTypes, shortcutLetters).map((hotkey) => ({
    letter: hotkey.letter,
    label: `New ${hotkey.typeDefinition.label}`,
  }));
  const findShortcut = { letter: findHotkeyLetter(shortcutLetters), label: "Find…" };
  return [...newEntityShortcuts, findShortcut];
}
