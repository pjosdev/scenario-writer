// The renderer's API calls, sign-in and sign-out. They're made here in the main process, so the session
// token never reaches the page and there's no CORS.
//
// Every request also says it comes from the server's own origin: the server's CSRF check turns away
// form-style posts (uploads) with no Origin, and this client isn't a cross-site page.
import { ipcMain } from "electron";

import {
  IPC_CHANNELS,
  type DesktopApiRequest,
  type DesktopApiResponse,
  type DesktopFormPart,
  type DesktopSignInResult,
} from "../preload/desktop-api-types";
import { isFromAppPage } from "./renderer-location";
import { SERVER_ORIGIN, serverUrlFor } from "./server";
import { clearSessionToken, readSessionToken, saveSessionToken } from "./session-token";

export function handleApiRequests() {
  ipcMain.handle(IPC_CHANNELS.apiRequest, (event, request: DesktopApiRequest) => {
    if (!isFromAppPage(event)) {
      throw new Error("API requests only come from the app's page");
    }
    return sendApiRequest(request);
  });

  ipcMain.handle(IPC_CHANNELS.signIn, (event, email: string, password: string) => {
    if (!isFromAppPage(event)) {
      throw new Error("Sign-in only comes from the app's page");
    }
    return signIn(email, password);
  });

  ipcMain.handle(IPC_CHANNELS.signOut, (event) => {
    if (!isFromAppPage(event)) {
      throw new Error("Sign-out only comes from the app's page");
    }
    return signOut();
  });
}

async function sendApiRequest(request: DesktopApiRequest): Promise<DesktopApiResponse> {
  // The token only ever goes to the API, never to another path or server.
  if (!request.path.startsWith("/api/")) {
    throw new Error(`Not an API path: ${request.path}`);
  }

  const headers = new Headers({ Origin: SERVER_ORIGIN });
  const sessionToken = await readSessionToken();
  if (sessionToken) {
    headers.set("Authorization", `Bearer ${sessionToken}`);
  }

  let body: string | FormData | undefined = undefined;
  if (request.formParts) {
    // No Content-Type: fetch adds the multipart boundary itself.
    body = formDataFrom(request.formParts);
  } else if (request.jsonBody !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(request.jsonBody);
  }

  const response = await fetch(serverUrlFor(request.path), {
    method: request.method,
    headers,
    body,
  });
  return plainResponseFrom(response);
}

function formDataFrom(formParts: DesktopFormPart[]) {
  const formData = new FormData();
  for (const formPart of formParts) {
    if (formPart.kind === "text") {
      formData.append(formPart.name, formPart.value);
      continue;
    }
    const fileBlob = new Blob([formPart.bytes], { type: formPart.mimeType });
    formData.append(formPart.name, fileBlob, formPart.filename);
  }
  return formData;
}

async function plainResponseFrom(response: Response): Promise<DesktopApiResponse> {
  const responseBytes = new Uint8Array(await response.arrayBuffer());
  return {
    status: response.status,
    statusText: response.statusText,
    headers: [...response.headers.entries()],
    bytes: responseBytes,
  };
}

async function signIn(email: string, password: string): Promise<DesktopSignInResult> {
  const response = await fetch(serverUrlFor("/api/auth/token"), {
    method: "POST",
    headers: { Origin: SERVER_ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    const errorBody = (await response.json().catch(() => ({}))) as { error?: string };
    const errorMessage = errorBody.error ?? `Sign-in failed (${response.status})`;
    return { isSignedIn: false, errorMessage };
  }
  const tokenBody = (await response.json()) as { token: string };
  await saveSessionToken(tokenBody.token);
  return { isSignedIn: true };
}

/** Ends the session on the server too. Signed out here even if the server can't be reached. */
async function signOut() {
  const sessionToken = await readSessionToken();
  await clearSessionToken();
  if (!sessionToken) {
    return;
  }
  try {
    await fetch(serverUrlFor("/api/auth/logout"), {
      method: "POST",
      headers: { Origin: SERVER_ORIGIN, Authorization: `Bearer ${sessionToken}` },
    });
  } catch {
    // Offline: the session expires on its own.
  }
}
