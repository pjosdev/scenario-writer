import type { EntityTypeDefinition } from "@workspace/shared/model";
import { AtSignIcon, MenuIcon, PlusIcon, SearchIcon } from "lucide-react";
import { useEffect, useState, type ReactNode, type RefObject, type SyntheticEvent } from "react";

import { useProject } from "../projects/use-projects.ts";
import { TypeIcon } from "../types/type-icon.tsx";
import { useSidebarDrawer, useWorkspaceProjectId } from "../workspace/workspace-context.tsx";
import type { EntityBodyEditorHandle } from "./entity-body-editor.tsx";
import type { CaptureIntent } from "./extensions/entity-shortcuts.ts";

/** With more types than this, the first two get buttons and "New" opens the popover to pick from all. */
const MAX_TYPE_BUTTONS = 3;
const TYPE_BUTTONS_WHEN_CROWDED = 2;

type BarButton = { label: string; icon: ReactNode; intent: CaptureIntent };

/**
 * Phones and touch screens: the Ctrl+Alt shortcuts as buttons above the keyboard, plus "@" and the
 * sidebar. The buttons cancel pointerdown so tapping them doesn't take focus from the text: the
 * keyboard stays up and the caret stays put.
 */
export function MobileEditingBar({
  bodyEditor,
}: {
  bodyEditor: RefObject<EntityBodyEditorHandle | null>;
}) {
  const projectId = useWorkspaceProjectId();
  const { project } = useProject(projectId);
  const sidebarDrawer = useSidebarDrawer();
  const keyboardHeight = useOnScreenKeyboardHeight();
  const captureButtons = buildCaptureButtons(project?.types ?? []);

  return (
    <div
      data-mobile-editing-bar
      role="toolbar"
      aria-label="Add to text"
      className="fixed inset-x-0 z-30 hidden gap-1 border-t bg-background px-2 pt-1.5 shadow-lg max-lg:flex pointer-coarse:flex"
      // oxlint-disable-next-line react/forbid-dom-props -- follows the on-screen keyboard, measured in JS
      style={{
        bottom: keyboardHeight,
        paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))",
      }}
    >
      {captureButtons.map((button) => (
        <MobileBarButton
          key={button.label}
          label={button.label}
          onPress={() => bodyEditor.current?.openCapture(button.intent)}
        >
          {button.icon}
        </MobileBarButton>
      ))}
      <MobileBarButton label="Link" onPress={() => bodyEditor.current?.typeMentionTrigger()}>
        <AtSignIcon className="size-4 text-violet-600 dark:text-violet-300" />
      </MobileBarButton>
      <span className="my-2 w-px shrink-0 bg-border lg:hidden" aria-hidden />
      <MobileBarButton label="Menu" isPhoneOnly onPress={sidebarDrawer.open}>
        <MenuIcon className="size-4" />
      </MobileBarButton>
    </div>
  );
}

function buildCaptureButtons(projectTypes: EntityTypeDefinition[]): BarButton[] {
  const isCrowded = projectTypes.length > MAX_TYPE_BUTTONS;
  let typesWithButtons = projectTypes;
  if (isCrowded) {
    typesWithButtons = projectTypes.slice(0, TYPE_BUTTONS_WHEN_CROWDED);
  }

  const typeButtons: BarButton[] = typesWithButtons.map((typeDefinition) => ({
    label: `+ ${typeDefinition.label}`,
    icon: <TypeIcon icon={typeDefinition.icon} className="size-4" />,
    intent: { mode: "new", type: typeDefinition.key },
  }));
  const buttons = [...typeButtons];
  if (isCrowded) {
    buttons.push({
      label: "+ New",
      icon: <PlusIcon className="size-4" />,
      intent: { mode: "new" },
    });
  }
  buttons.push({
    label: "Find",
    icon: <SearchIcon className="size-4" />,
    intent: { mode: "search" },
  });
  return buttons;
}

/** Tapping a bar button mustn't take focus from the text (the keyboard would drop). */
function keepEditorFocus(event: SyntheticEvent) {
  event.preventDefault();
}

function MobileBarButton({
  label,
  isPhoneOnly = false,
  onPress,
  children,
}: {
  label: string;
  /** Only below the large breakpoint (wider touch screens always show the sidebar). */
  isPhoneOnly?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const visibilityClass = isPhoneOnly ? "lg:hidden" : "";

  return (
    <button
      type="button"
      className={`flex min-h-11 min-w-0 flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-lg bg-muted px-0.5 py-1 text-xs font-medium active:brightness-90 ${visibilityClass}`}
      onPointerDown={keepEditorFocus}
      onMouseDown={keepEditorFocus}
      onClick={onPress}
    >
      {children}
      <span className="max-w-full truncate">{label}</span>
    </button>
  );
}

/**
 * How far the on-screen keyboard covers the bottom of the window. Mobile browsers otherwise leave
 * fixed bars hidden behind it.
 */
function useOnScreenKeyboardHeight() {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const visualViewport = window.visualViewport;
    if (!visualViewport) {
      return;
    }
    const viewport = visualViewport;
    function measure() {
      const coveredHeight = window.innerHeight - viewport.height - viewport.offsetTop;
      setKeyboardHeight(Math.max(0, Math.round(coveredHeight)));
    }
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, []);

  return keyboardHeight;
}
