// What crosses between the renderer and the main process. IPC can't carry Request, Response, FormData or
// File objects, so API requests and responses travel as these plain shapes and are rebuilt on each side.

/** One part of a multipart upload. */
export type DesktopFormPart =
  | { kind: "text"; name: string; value: string }
  | { kind: "file"; name: string; filename: string; mimeType: string; bytes: Uint8Array };

export type DesktopApiRequest = {
  /** Starts with /api/. The main process adds the server's address and the session token. */
  path: string;
  method: string;
  jsonBody?: unknown;
  formParts?: DesktopFormPart[];
};

export type DesktopApiResponse = {
  status: number;
  statusText: string;
  headers: [string, string][];
  bytes: Uint8Array;
};

export type DesktopSignInResult =
  | { isSignedIn: true }
  | { isSignedIn: false; errorMessage: string };

/** A shortcut in the app menu: Ctrl+Alt (⌘+Alt on a Mac) + `letter`. */
export type DesktopMenuShortcut = { letter: string; label: string };

/** The IPC channel names, in one place so the two sides can't drift apart. */
export const IPC_CHANNELS = {
  apiRequest: "api:request",
  signIn: "auth:sign-in",
  signOut: "auth:sign-out",
  setMenuShortcuts: "menu:set-shortcuts",
  menuShortcut: "menu:shortcut",
} as const;
