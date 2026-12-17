import { describe, expect, it } from "vitest";

import { mediaIdFromSrc, storedMediaSrc } from "./media-src";

const MEDIA_ID = "b92c70c1-14c6-49f2-a8a6-78b5e29479a6";

describe("storedMediaSrc", () => {
  it("is the web app's media path, whichever app inserts the image", () => {
    expect(storedMediaSrc(MEDIA_ID)).toBe(`/api/media/${MEDIA_ID}`);
  });
});

describe("mediaIdFromSrc", () => {
  it("reads the id from the stored path", () => {
    expect(mediaIdFromSrc(`/api/media/${MEDIA_ID}`)).toBe(MEDIA_ID);
  });

  it("reads the id from the desktop app's address", () => {
    expect(mediaIdFromSrc(`sw-media://media/${MEDIA_ID}`)).toBe(MEDIA_ID);
  });

  it("reads the id from a full web address", () => {
    expect(mediaIdFromSrc(`https://writer.pjos.dev/api/media/${MEDIA_ID}`)).toBe(MEDIA_ID);
  });

  it("leaves other images alone", () => {
    expect(mediaIdFromSrc("https://example.com/picture.png")).toBeUndefined();
  });
});
