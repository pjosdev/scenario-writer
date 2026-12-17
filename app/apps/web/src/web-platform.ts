// The web app's side of the Platform interface: same-origin fetch with the session cookie,
// and a hidden <input type="file"> for picking files.
import {
  pickFilesWithFileInput,
  type ApiRequestOptions,
  type Platform,
  type SignInResult,
} from "@workspace/ui/features/platform/platform.ts";

async function requestApi(path: string, options: ApiRequestOptions = {}) {
  const headers = new Headers();
  let body: BodyInit | undefined = undefined;

  if (options.formBody) {
    // No Content-Type: the browser adds the multipart boundary itself.
    body = options.formBody;
  } else if (options.jsonBody !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.jsonBody);
  }

  return fetch(path, {
    method: options.method ?? "GET",
    headers,
    body,
    credentials: "same-origin",
  });
}

async function signIn(email: string, password: string): Promise<SignInResult> {
  const response = await requestApi("/api/auth/login", {
    method: "POST",
    jsonBody: { email, password },
  });
  if (response.ok) {
    return { isSignedIn: true };
  }
  const errorBody = (await response.json().catch(() => ({}))) as { error?: string };
  const errorMessage = errorBody.error ?? `Sign-in failed (${response.status})`;
  return { isSignedIn: false, errorMessage };
}

async function signOut() {
  await requestApi("/api/auth/logout", { method: "POST" });
}

function mediaUrl(mediaId: string) {
  return `/api/media/${mediaId}`;
}

export const webPlatform: Platform = {
  kind: "web",
  requestApi,
  signIn,
  signOut,
  mediaUrl,
  pickFiles: pickFilesWithFileInput,
};
