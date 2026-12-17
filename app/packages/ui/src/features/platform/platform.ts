// What the shared UI needs from the app it runs in. The web app and the desktop app each implement it.
//
// The UI never calls `fetch` or opens file pickers itself: the web app talks to the API with its session
// cookie, the desktop app goes through Electron's main process with a bearer token, and each picks files
// its own way.

export type ApiRequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** Sent as JSON. */
  jsonBody?: unknown;
  /** Sent as multipart form data (file uploads). */
  formBody?: FormData;
};

export type SignInResult = { isSignedIn: true } | { isSignedIn: false; errorMessage: string };

export type PickFilesOptions = {
  /** An `accept` string like "image/*,video/*,audio/*". */
  accept: string;
  allowsMultiple: boolean;
};

/** A shortcut shown in the desktop app's menu: Ctrl+Alt (⌘+Alt on a Mac) + `letter`. */
export type AppMenuShortcut = { letter: string; label: string };

/** The desktop app's native menu. The web app has none. */
export type AppMenu = {
  /** Show these shortcuts in the menu, as real accelerators. An empty list removes them. */
  setShortcuts: (shortcuts: AppMenuShortcut[]) => void;
  /** Called with the letter when one of them is chosen (from the menu or the keyboard). Returns a stop function. */
  onShortcut: (listener: (letter: string) => void) => () => void;
};

export type Platform = {
  /** "web" or "desktop", for the few places the UI looks different. */
  kind: "web" | "desktop";

  /** Send a request to the API. `path` starts with /api. Resolves for every HTTP status. */
  requestApi: (path: string, options?: ApiRequestOptions) => Promise<Response>;

  /** Sign in with email and password. */
  signIn: (email: string, password: string) => Promise<SignInResult>;

  /** End the session. */
  signOut: () => Promise<void>;

  /** The URL an <img> or <video> can load an uploaded file from. */
  mediaUrl: (mediaId: string) => string;

  /** Ask for files to upload. Resolves with none if the person cancels. */
  pickFiles: (options: PickFilesOptions) => Promise<File[]>;

  /** Only on desktop. */
  appMenu?: AppMenu;
};

/** Picks files with a hidden <input type="file">. Both apps use it: Electron shows its native dialog for it. */
export function pickFilesWithFileInput(options: PickFilesOptions): Promise<File[]> {
  return new Promise((resolve) => {
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = options.accept;
    fileInput.multiple = options.allowsMultiple;
    fileInput.addEventListener("change", () => {
      const pickedFiles = [...(fileInput.files ?? [])];
      resolve(pickedFiles);
    });
    fileInput.addEventListener("cancel", () => {
      resolve([]);
    });
    fileInput.click();
  });
}
