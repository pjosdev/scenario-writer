// The desktop app's side of the Platform interface. Requests go to the main process (window.desktop), which
// adds the server's address and the session token; uploaded files load from sw-media:// (see media-protocol.ts).
import {
  pickFilesWithFileInput,
  type ApiRequestOptions,
  type AppMenu,
  type Platform,
} from "@workspace/ui/features/platform/platform.ts";

import type { DesktopFormPart } from "../../preload/desktop-api-types";

// Statuses whose Response can't have a body (the constructor throws if given one).
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

async function requestApi(path: string, options: ApiRequestOptions = {}) {
  let formParts: DesktopFormPart[] | undefined = undefined;
  if (options.formBody) {
    formParts = await formPartsFrom(options.formBody);
  }

  const plainResponse = await window.desktop.requestApi({
    path,
    method: options.method ?? "GET",
    jsonBody: options.jsonBody,
    formParts,
  });

  let responseBody: Uint8Array<ArrayBuffer> | null = new Uint8Array(plainResponse.bytes);
  if (NULL_BODY_STATUSES.has(plainResponse.status)) {
    responseBody = null;
  }
  return new Response(responseBody, {
    status: plainResponse.status,
    statusText: plainResponse.statusText,
    headers: plainResponse.headers,
  });
}

/** FormData can't cross to the main process, so each part goes as text or as the file's bytes. */
async function formPartsFrom(formBody: FormData) {
  const formParts: DesktopFormPart[] = [];
  for (const [name, value] of formBody.entries()) {
    if (typeof value === "string") {
      formParts.push({ kind: "text", name, value });
      continue;
    }
    const fileBytes = new Uint8Array(await value.arrayBuffer());
    formParts.push({
      kind: "file",
      name,
      filename: value.name,
      mimeType: value.type,
      bytes: fileBytes,
    });
  }
  return formParts;
}

function mediaUrl(mediaId: string) {
  return `sw-media://media/${mediaId}`;
}

const appMenu: AppMenu = {
  setShortcuts: (shortcuts) => window.desktop.setMenuShortcuts(shortcuts),
  onShortcut: (listener) => window.desktop.onMenuShortcut(listener),
};

export const desktopPlatform: Platform = {
  kind: "desktop",
  requestApi,
  signIn: (email, password) => window.desktop.signIn(email, password),
  signOut: () => window.desktop.signOut(),
  mediaUrl,
  pickFiles: pickFilesWithFileInput,
  appMenu,
};
