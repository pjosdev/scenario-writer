// Images in the text. The document always stores an uploaded image as "/api/media/<id>" (see media-src.ts),
// and each app shows it from its own address: the same path on web, sw-media://media/<id> on desktop.
// Copying an image and pasting it back turns the shown address into the stored one again.
import { Image, type ImageOptions } from "@tiptap/extension-image";

import { mediaIdFromSrc, storedMediaSrc } from "../../media/media-src.ts";

type EntityImageOptions = ImageOptions & {
  /** The address this app loads an uploaded file from (Platform.mediaUrl). */
  mediaUrl: (mediaId: string) => string;
};

export const EntityImage = Image.extend<EntityImageOptions>({
  addOptions() {
    return {
      ...this.parent?.(),
      inline: false,
      allowBase64: false,
      mediaUrl: storedMediaSrc,
    } as EntityImageOptions;
  },

  addAttributes() {
    const options = this.options;
    return {
      ...this.parent?.(),
      src: {
        default: null,
        parseHTML: (element) => storedSrc(element.getAttribute("src")),
        renderHTML: (attributes) => ({ src: shownSrc(attributes.src, options.mediaUrl) }),
      },
    };
  },
});

/** An uploaded file's stored address; any other image keeps its own. */
function storedSrc(src: string | null) {
  if (!src) {
    return null;
  }
  const mediaId = mediaIdFromSrc(src);
  if (!mediaId) {
    return src;
  }
  return storedMediaSrc(mediaId);
}

/** The address this app shows an image from. */
function shownSrc(src: unknown, mediaUrl: (mediaId: string) => string) {
  if (typeof src !== "string") {
    return null;
  }
  const mediaId = mediaIdFromSrc(src);
  if (!mediaId) {
    return src;
  }
  return mediaUrl(mediaId);
}
