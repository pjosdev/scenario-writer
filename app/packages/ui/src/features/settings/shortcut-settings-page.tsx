import { Button } from "@workspace/ui/components/ui/button";
import { cn } from "@workspace/ui/lib/utils";
import { useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

import { useProjects } from "../projects/use-projects.ts";
import { modifierKeyLabel } from "../shortcuts/entity-hotkeys.ts";
import {
  lettersWithout,
  rowUsingLetter,
  shortcutSettingRows,
  type ShortcutSettingRow,
} from "../shortcuts/shortcut-setting-rows.ts";
import { useSaveShortcutLetters, useShortcutLetters } from "../shortcuts/use-shortcut-letters.ts";
import { SettingsGroup, SettingsPage } from "./settings-layout.tsx";

const LETTER_KEY_CODE_PATTERN = /^Key[A-Z]$/;
const KEY_CAP_CLASSES =
  "flex h-7 min-w-7 items-center justify-center rounded-md bg-sidebar-accent px-2 font-sans text-sm text-neutral-800 dark:text-neutral-200";

/**
 * Settings > Keyboard shortcuts: the letter each shortcut uses with Ctrl+Alt (⌘+Alt on a Mac). Click a
 * letter, press another. Saved to the person's account, so web and desktop use the same ones.
 */
export function ShortcutSettingsPage() {
  const projectsQuery = useProjects();
  const shortcutLetters = useShortcutLetters();
  const saveShortcutLetters = useSaveShortcutLetters();
  const [recordingAction, setRecordingAction] = useState<string | null>(null);
  const [takenMessage, setTakenMessage] = useState<string | null>(null);

  const modifierKey = modifierKeyLabel();
  const rows = shortcutSettingRows(projectsQuery.data ?? [], shortcutLetters);
  const findRows = rows.filter((row) => row.projectNames.length === 0);
  const newEntityRows = rows.filter((row) => row.projectNames.length > 0);
  const hasChosenLetters = Object.keys(shortcutLetters).length > 0;

  function startRecording(action: string) {
    setTakenMessage(null);
    setRecordingAction(action);
  }

  function chooseLetter(action: string, letter: string) {
    setRecordingAction(null);
    const otherRow = rowUsingLetter(rows, action, letter);
    if (otherRow) {
      setTakenMessage(`${modifierKey} Alt ${letter} is already ${otherRow.label}.`);
      return;
    }
    saveShortcutLetters.mutate({ ...shortcutLetters, [action]: letter });
  }

  function resetLetter(action: string) {
    setTakenMessage(null);
    saveShortcutLetters.mutate(lettersWithout(shortcutLetters, action));
  }

  function resetAllLetters() {
    setTakenMessage(null);
    saveShortcutLetters.mutate({});
  }

  const rowActions: ShortcutRowActions = {
    modifierKey,
    recordingAction,
    onStartRecording: startRecording,
    onCancelRecording: () => setRecordingAction(null),
    onChooseLetter: chooseLetter,
    onReset: resetLetter,
  };

  return (
    <SettingsPage
      title="Keyboard shortcuts"
      description={`While writing, hold ${modifierKey} and Alt and press a letter. Click a letter to change it. They're saved to your account, so the web and desktop apps use the same ones.`}
    >
      <ShortcutProblem takenMessage={takenMessage} hasSaveFailed={saveShortcutLetters.isError} />
      <SettingsGroup title="Writing">
        <ShortcutList>
          <MentionRow />
          {findRows.map((row) => (
            <ShortcutSettingRowView key={row.action} row={row} rowActions={rowActions} />
          ))}
        </ShortcutList>
      </SettingsGroup>
      <SettingsGroup title="New entities" description="One for each type in your projects.">
        <ShortcutList>
          {newEntityRows.map((row) => (
            <ShortcutSettingRowView key={row.action} row={row} rowActions={rowActions} />
          ))}
        </ShortcutList>
      </SettingsGroup>
      <ResetAllButton hasChosenLetters={hasChosenLetters} onResetAll={resetAllLetters} />
    </SettingsPage>
  );
}

type ShortcutRowActions = {
  modifierKey: string;
  recordingAction: string | null;
  onStartRecording: (action: string) => void;
  onCancelRecording: () => void;
  onChooseLetter: (action: string, letter: string) => void;
  onReset: (action: string) => void;
};

function ShortcutProblem({
  takenMessage,
  hasSaveFailed,
}: {
  takenMessage: string | null;
  hasSaveFailed: boolean;
}) {
  let message = takenMessage;
  if (hasSaveFailed) {
    message = "Couldn't save your shortcuts. Try again.";
  }
  if (!message) {
    return null;
  }
  return (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

function ShortcutList({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col divide-y rounded-xl border px-4">{children}</ul>;
}

/** @ isn't a Ctrl+Alt shortcut: it's typed in the text, so it can't be changed. */
function MentionRow() {
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <ShortcutRowLabel label="Mention" detail="Type it in the text" />
      <kbd className={KEY_CAP_CLASSES}>@</kbd>
    </li>
  );
}

function ShortcutSettingRowView({
  row,
  rowActions,
}: {
  row: ShortcutSettingRow;
  rowActions: ShortcutRowActions;
}) {
  const isRecording = rowActions.recordingAction === row.action;
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <ShortcutRowLabel label={row.label} detail={projectNamesText(row.projectNames)} />
      <div className="flex shrink-0 items-center gap-1">
        <ResetButton row={row} onReset={rowActions.onReset} />
        <kbd className={KEY_CAP_CLASSES}>{rowActions.modifierKey}</kbd>
        <kbd className={KEY_CAP_CLASSES}>Alt</kbd>
        <LetterButton
          row={row}
          isRecording={isRecording}
          onStartRecording={() => rowActions.onStartRecording(row.action)}
          onCancelRecording={rowActions.onCancelRecording}
          onChooseLetter={(letter) => rowActions.onChooseLetter(row.action, letter)}
        />
      </div>
    </li>
  );
}

/** "In SuperQuest6 and Book Two", or nothing for Find. */
function projectNamesText(projectNames: string[]) {
  if (projectNames.length === 0) {
    return undefined;
  }
  if (projectNames.length === 1) {
    return `In ${projectNames[0]}`;
  }
  const lastProjectName = projectNames.at(-1);
  const otherProjectNames = projectNames.slice(0, -1).join(", ");
  return `In ${otherProjectNames} and ${lastProjectName}`;
}

function ShortcutRowLabel({ label, detail }: { label: string; detail: string | undefined }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="text-sm text-foreground">{label}</span>
      <ShortcutRowDetail detail={detail} />
    </div>
  );
}

function ShortcutRowDetail({ detail }: { detail: string | undefined }) {
  if (!detail) {
    return null;
  }
  return <span className="truncate text-xs text-muted-foreground">{detail}</span>;
}

function ResetButton({
  row,
  onReset,
}: {
  row: ShortcutSettingRow;
  onReset: (action: string) => void;
}) {
  if (!row.isChosen) {
    return null;
  }
  return (
    <Button
      variant="ghost"
      size="xs"
      className="mr-1 text-muted-foreground"
      onClick={() => onReset(row.action)}
    >
      Reset
    </Button>
  );
}

type LetterButtonProps = {
  row: ShortcutSettingRow;
  isRecording: boolean;
  onStartRecording: () => void;
  onCancelRecording: () => void;
  onChooseLetter: (letter: string) => void;
};

/** The letter's key cap. Click it, then press a letter (Escape cancels). */
function LetterButton({
  row,
  isRecording,
  onStartRecording,
  onCancelRecording,
  onChooseLetter,
}: LetterButtonProps) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    // Safari doesn't focus buttons on click, and the key press has to reach this one.
    event.currentTarget.focus();
    onStartRecording();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!isRecording) {
      return;
    }
    if (event.key === "Tab") {
      onCancelRecording();
      return;
    }
    event.preventDefault();
    if (event.key === "Escape") {
      onCancelRecording();
      return;
    }
    const letter = pressedLetter(event);
    if (letter) {
      onChooseLetter(letter);
    }
  }

  let label = row.letter;
  let recordingClass = "";
  if (isRecording) {
    label = "Press a letter";
    recordingClass = "border-ring bg-background text-muted-foreground";
  }

  return (
    <button
      type="button"
      aria-label={`Change the letter for ${row.label}, now ${row.letter}`}
      className={cn(
        KEY_CAP_CLASSES,
        "border border-transparent font-medium hover:border-neutral-300 focus-visible:outline-2 focus-visible:outline-ring dark:hover:border-neutral-600",
        recordingClass,
      )}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onBlur={onCancelRecording}
    >
      {label}
    </button>
  );
}

/** The A–Z letter pressed, whatever the keyboard layout (from event.code), or undefined. */
function pressedLetter(event: KeyboardEvent) {
  if (LETTER_KEY_CODE_PATTERN.test(event.code)) {
    return event.code.slice("Key".length);
  }
  const typedKey = event.key.toUpperCase();
  if (/^[A-Z]$/.test(typedKey)) {
    return typedKey;
  }
  return undefined;
}

function ResetAllButton({
  hasChosenLetters,
  onResetAll,
}: {
  hasChosenLetters: boolean;
  onResetAll: () => void;
}) {
  if (!hasChosenLetters) {
    return null;
  }
  return (
    <div>
      <Button variant="outline" onClick={onResetAll}>
        Reset all to defaults
      </Button>
    </div>
  );
}
