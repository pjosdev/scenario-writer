// Where the window's page comes from: the renderer dev server while developing, the built files once packaged.
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { app, type BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from "electron";

const isDevelopment = !app.isPackaged;
const builtIndexFileUrl = pathToFileURL(join(import.meta.dirname, "../renderer/index.html")).href;

function developmentServerUrl() {
  if (!isDevelopment) {
    return undefined;
  }
  return process.env.ELECTRON_RENDERER_URL;
}

export function loadRenderer(window: BrowserWindow) {
  const serverUrl = developmentServerUrl();
  if (serverUrl) {
    return window.loadURL(serverUrl);
  }
  return window.loadURL(builtIndexFileUrl);
}

/**
 * Whether a URL is the app's own page. Routes live in the hash, so the page itself never changes:
 * anything else (a dropped file, a link) is somewhere the window must not go.
 */
export function isAppUrl(url: string) {
  const serverUrl = developmentServerUrl();
  if (serverUrl) {
    return new URL(url).origin === new URL(serverUrl).origin;
  }
  const urlWithoutHash = url.split("#")[0];
  return urlWithoutHash === builtIndexFileUrl;
}

/** Whether an IPC message came from the app's own page (and not from anything else that got loaded). */
export function isFromAppPage(event: IpcMainEvent | IpcMainInvokeEvent) {
  const senderUrl = event.senderFrame?.url;
  if (!senderUrl) {
    return false;
  }
  return isAppUrl(senderUrl);
}
