// How the text stores an uploaded image's address, whichever app inserted it: the web app's
// "/api/media/<id>". The server reads the id back out of it for agents (see render.ts), and the desktop
// app swaps it for its own media address when it shows the image (see entity-image.ts).

export function storedMediaSrc(mediaId: string) {
  return `/api/media/${mediaId}`;
}

// The id at the end of either app's media address: "/api/media/<id>" or "sw-media://media/<id>".
const MEDIA_ID_AT_END_PATTERN = /media\/([0-9a-f-]{36})$/;

/** The media id in an image address, or undefined when it isn't an uploaded file. */
export function mediaIdFromSrc(src: string) {
  const mediaIdMatch = src.match(MEDIA_ID_AT_END_PATTERN);
  if (!mediaIdMatch) {
    return undefined;
  }
  return mediaIdMatch[1];
}
