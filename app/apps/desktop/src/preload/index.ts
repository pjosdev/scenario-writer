// The only bridge between the renderer and the main process. Everything the renderer may ask of
// the desktop goes through `window.desktop`, and nothing else from Node or Electron is exposed.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

import {
  IPC_CHANNELS,
  type DesktopApiRequest,
  type DesktopApiResponse,
  type DesktopMenuShortcut,
  type DesktopSignInResult,
} from "./desktop-api-types";

const desktopBridge = {
  platform: process.platform,

  /** Sent by the main process with the session token. */
  requestApi(request: DesktopApiRequest): Promise<DesktopApiResponse> {
    return ipcRenderer.invoke(IPC_CHANNELS.apiRequest, request);
  },

  /** Signs in and keeps the session token in the main process (encrypted on disk). */
  signIn(email: string, password: string): Promise<DesktopSignInResult> {
    return ipcRenderer.invoke(IPC_CHANNELS.signIn, email, password);
  },

  signOut(): Promise<void> {
    return ipcRenderer.invoke(IPC_CHANNELS.signOut);
  },

  /** Puts these shortcuts in the app menu. An empty list takes them out. */
  setMenuShortcuts(shortcuts: DesktopMenuShortcut[]) {
    ipcRenderer.send(IPC_CHANNELS.setMenuShortcuts, shortcuts);
  },

  /** Calls `listener` with the letter when a menu shortcut is chosen. Returns a stop function. */
  onMenuShortcut(listener: (letter: string) => void) {
    function handleMenuShortcut(_event: IpcRendererEvent, letter: string) {
      listener(letter);
    }
    ipcRenderer.on(IPC_CHANNELS.menuShortcut, handleMenuShortcut);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.menuShortcut, handleMenuShortcut);
    };
  },
};

export type DesktopBridge = typeof desktopBridge;

contextBridge.exposeInMainWorld("desktop", desktopBridge);
