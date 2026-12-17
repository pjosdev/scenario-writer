// Uploaded files need the session token, which an <img> or <video> can't send. So the page loads them from
// sw-media://media/<id>, and this fetches them from the server with the token. Range requests are passed
// on, so videos and audio can seek.
import { protocol } from "electron";

import { SERVER_ORIGIN, serverUrlFor } from "./server";
import { readSessionToken } from "./session-token";

const MEDIA_SCHEME = "sw-media";
const MEDIA_HOST = "media";
const MEDIA_ID_PATTERN = /^[0-9a-f-]{36}$/;

/** Must run before the app is ready. */
export function registerMediaScheme() {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
    },
  ]);
}

export function handleMediaRequests() {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    const requestUrl = new URL(request.url);
    const mediaId = requestUrl.pathname.slice(1);
    const isMediaAddress = requestUrl.host === MEDIA_HOST && MEDIA_ID_PATTERN.test(mediaId);
    if (!isMediaAddress) {
      return new Response("Not found", { status: 404 });
    }

    const headers = new Headers({ Origin: SERVER_ORIGIN });
    const sessionToken = await readSessionToken();
    if (sessionToken) {
      headers.set("Authorization", `Bearer ${sessionToken}`);
    }
    const rangeHeader = request.headers.get("Range");
    if (rangeHeader) {
      headers.set("Range", rangeHeader);
    }
    return fetch(serverUrlFor(`/api/media/${mediaId}`), { headers });
  });
}
