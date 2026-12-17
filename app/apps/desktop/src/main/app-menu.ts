// The native app menu. Edit (undo, copy, paste…), View and Window are Electron's standard ones; Insert holds
// the open project's shortcuts as real accelerators (Ctrl+Alt, ⌘+Alt on a Mac). The page sends the list
// when an entity opens (the Shortcuts panel's list) and an empty one when it closes.
import { BrowserWindow, ipcMain, Menu, type MenuItemConstructorOptions } from "electron";

import { IPC_CHANNELS, type DesktopMenuShortcut } from "../preload/desktop-api-types";
import { isFromAppPage } from "./renderer-location";

const isMac = process.platform === "darwin";
const LETTER_PATTERN = /^[A-Z]$/;
const MOST_SHORTCUTS = 26;
const LONGEST_LABEL = 80;

export function installAppMenu() {
  showAppMenu([]);

  ipcMain.on(IPC_CHANNELS.setMenuShortcuts, (event, shortcuts: unknown) => {
    if (!isFromAppPage(event)) {
      return;
    }
    showAppMenu(validShortcuts(shortcuts));
  });
}

function showAppMenu(shortcuts: DesktopMenuShortcut[]) {
  const appMenu = Menu.buildFromTemplate(menuTemplate(shortcuts));
  Menu.setApplicationMenu(appMenu);
}

function menuTemplate(shortcuts: DesktopMenuShortcut[]) {
  const template: MenuItemConstructorOptions[] = [];
  if (isMac) {
    template.push({ role: "appMenu" });
  }
  template.push({ role: "fileMenu" });
  template.push({ role: "editMenu" });
  if (shortcuts.length > 0) {
    template.push(insertMenu(shortcuts));
  }
  template.push({ role: "viewMenu" });
  template.push({ role: "windowMenu" });
  return template;
}

function insertMenu(shortcuts: DesktopMenuShortcut[]): MenuItemConstructorOptions {
  const shortcutItems = shortcuts.map((shortcut) => ({
    label: shortcut.label,
    accelerator: `CommandOrControl+Alt+${shortcut.letter}`,
    click: () => sendShortcutToPage(shortcut.letter),
  }));
  return { label: "Insert", submenu: shortcutItems };
}

function sendShortcutToPage(letter: string) {
  const focusedWindow = BrowserWindow.getFocusedWindow();
  if (!focusedWindow) {
    return;
  }
  focusedWindow.webContents.send(IPC_CHANNELS.menuShortcut, letter);
}

/** Only well-formed shortcuts from the page make it into the menu. */
function validShortcuts(shortcuts: unknown): DesktopMenuShortcut[] {
  if (!Array.isArray(shortcuts)) {
    return [];
  }
  const shortcutsToShow: DesktopMenuShortcut[] = [];
  for (const shortcut of shortcuts.slice(0, MOST_SHORTCUTS)) {
    const hasLetter = typeof shortcut?.letter === "string" && LETTER_PATTERN.test(shortcut.letter);
    const hasLabel = typeof shortcut?.label === "string" && shortcut.label.length <= LONGEST_LABEL;
    if (hasLetter && hasLabel) {
      shortcutsToShow.push({ letter: shortcut.letter, label: shortcut.label });
    }
  }
  return shortcutsToShow;
}
