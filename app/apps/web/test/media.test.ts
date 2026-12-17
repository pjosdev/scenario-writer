import { describe, expect, it } from "vitest";

import { callApi, createSignedInUser } from "./helpers";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

type MediaRow = { id: string; filename: string; mime: string; size: number };
type UploadResponse = { media: MediaRow[]; coverId: string | null };

async function setUpCharacter(email: string) {
  const owner = await createSignedInUser(email);
  const projectResponse = await callApi("/api/projects", {
    sessionCookie: owner.sessionCookie,
    json: { name: "Gallery" },
  });
  const project = (await projectResponse.json()) as { id: string };
  const characterResponse = await callApi("/api/entities", {
    sessionCookie: owner.sessionCookie,
    json: { projectId: project.id, type: "character", name: "Junichi" },
  });
  const character = (await characterResponse.json()) as { id: string };
  return { sessionCookie: owner.sessionCookie, characterId: character.id };
}

function pngUpload(filename: string) {
  const formData = new FormData();
  formData.append("file", new File([PNG_BYTES], filename, { type: "image/png" }));
  return formData;
}

describe("media", () => {
  it("uploads an image, makes it the portrait and serves it back", async () => {
    const { sessionCookie, characterId } = await setUpCharacter("uploader@example.com");

    const uploadResponse = await callApi(`/api/entities/${characterId}/media`, {
      sessionCookie,
      formData: pngUpload("portrait.png"),
    });
    expect(uploadResponse.status).toBe(201);
    const upload = (await uploadResponse.json()) as UploadResponse;
    const uploadedImage = upload.media[0];
    expect(uploadedImage).toEqual(
      expect.objectContaining({ filename: "portrait.png", mime: "image/png" }),
    );
    expect(upload.coverId).toBe(uploadedImage?.id);

    const fileResponse = await callApi(`/api/media/${uploadedImage?.id}`, { sessionCookie });
    expect(fileResponse.status).toBe(200);
    expect(fileResponse.headers.get("Content-Type")).toBe("image/png");
    expect(new Uint8Array(await fileResponse.arrayBuffer())).toEqual(PNG_BYTES);
  });

  it("serves byte ranges for seeking in video and audio", async () => {
    const { sessionCookie, characterId } = await setUpCharacter("ranges@example.com");
    const uploadResponse = await callApi(`/api/entities/${characterId}/media`, {
      sessionCookie,
      formData: pngUpload("ranged.png"),
    });
    const upload = (await uploadResponse.json()) as UploadResponse;

    const rangeResponse = await callApi(`/api/media/${upload.media[0]?.id}`, {
      sessionCookie,
      headers: { Range: "bytes=0-3" },
    });
    expect(rangeResponse.status).toBe(206);
    expect(rangeResponse.headers.get("Content-Range")).toBe(`bytes 0-3/${PNG_BYTES.length}`);
    expect(new Uint8Array(await rangeResponse.arrayBuffer())).toEqual(PNG_BYTES.slice(0, 4));
  });

  it("clears the portrait when its image is deleted", async () => {
    const { sessionCookie, characterId } = await setUpCharacter("deleter@example.com");
    const uploadResponse = await callApi(`/api/entities/${characterId}/media`, {
      sessionCookie,
      formData: pngUpload("gone.png"),
    });
    const upload = (await uploadResponse.json()) as UploadResponse;

    const deleteResponse = await callApi(`/api/media/${upload.media[0]?.id}`, {
      method: "DELETE",
      sessionCookie,
    });
    const deleteResult = (await deleteResponse.json()) as { coverId: string | null };
    expect(deleteResult.coverId).toBeNull();
  });

  it("accepts uploads through an upload link without a session", async () => {
    const { sessionCookie, characterId } = await setUpCharacter("upload-link@example.com");
    const linkResponse = await callApi(`/api/entities/${characterId}/upload-links`, {
      sessionCookie,
      json: {},
    });
    expect(linkResponse.status).toBe(201);
    const uploadLink = (await linkResponse.json()) as { url: string };
    const uploadPath = new URL(uploadLink.url).pathname;

    const uploadResponse = await callApi(uploadPath, { formData: pngUpload("from-curl.png") });
    expect(uploadResponse.status).toBe(201);
  });
});
