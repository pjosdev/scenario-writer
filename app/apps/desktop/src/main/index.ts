// The Electron main process: opens the window and keeps it locked down. The renderer is the same
// React app as the web, and talks to the main process only through the preload script.
import { join } from "node:path";

import { app, BrowserWindow, shell } from "electron";

import { handleApiRequests } from "./api-requests";
import { installAppMenu } from "./app-menu";
import { handleMediaRequests, registerMediaScheme } from "./media-protocol";
import { isAppUrl, loadRenderer } from "./renderer-location";

function createMainWindow() {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    // No title bar: the traffic lights sit inside the sidebar, as in the Figma design.
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  lockDownNavigation(mainWindow);
  void loadRenderer(mainWindow);

  return mainWindow;
}

function isWebLink(url: string) {
  return url.startsWith("https://") || url.startsWith("http://");
}

/**
 * The window only ever shows the app. Links to the web open in the default browser instead, and a file
 * dropped outside a drop zone doesn't replace the app with that file.
 */
function lockDownNavigation(window: BrowserWindow) {
  window.webContents.on("will-navigate", (event, url) => {
    if (isAppUrl(url)) {
      return;
    }
    event.preventDefault();
    if (isWebLink(url)) {
      void shell.openExternal(url);
    }
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebLink(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
}

registerMediaScheme();

void app.whenReady().then(() => {
  handleMediaRequests();
  handleApiRequests();
  installAppMenu();
  createMainWindow();

  // macOS: clicking the dock icon with no windows open opens a new one.
  app.on("activate", () => {
    const hasNoWindows = BrowserWindow.getAllWindows().length === 0;
    if (hasNoWindows) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  // macOS apps stay running with no windows; elsewhere, closing the last window quits.
  if (process.platform !== "darwin") {
    app.quit();
  }
});
