import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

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
  return pngUploadOfSeveral([filename]);
}

function pngUploadOfSeveral(filenames: string[]) {
  const formData = new FormData();
  for (const filename of filenames) {
    formData.append("file", new File([PNG_BYTES], filename, { type: "image/png" }));
  }
  return formData;
}

async function listGallery(sessionCookie: string, characterId: string) {
  const response = await callApi(`/api/entities/${characterId}/media`, { sessionCookie });
  return (await response.json()) as MediaRow[];
}

async function countStoredFiles() {
  const storedFiles = await env.MEDIA.list();
  return storedFiles.objects.length;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("uploading a set of files", () => {
  it("saves every file of a multi-file drop", async () => {
    const { sessionCookie, characterId } = await setUpCharacter("several@example.com");

    const uploadResponse = await callApi(`/api/entities/${characterId}/media`, {
      sessionCookie,
      formData: pngUploadOfSeveral(["one.png", "two.png", "three.png"]),
    });

    expect(uploadResponse.status).toBe(201);
    const upload = (await uploadResponse.json()) as UploadResponse;
    expect(upload.media).toHaveLength(3);
    expect(upload.coverId).toBe(upload.media[0]?.id);
    expect(await listGallery(sessionCookie, characterId)).toHaveLength(3);
  });

  it("has no cap on the number of files", async () => {
    const { sessionCookie, characterId } = await setUpCharacter("many@example.com");
    const filenames = Array.from({ length: 25 }, (_unusedItem, index) => `image-${index}.png`);

    const uploadResponse = await callApi(`/api/entities/${characterId}/media`, {
      sessionCookie,
      formData: pngUploadOfSeveral(filenames),
    });

    expect(uploadResponse.status).toBe(201);
    expect(await listGallery(sessionCookie, characterId)).toHaveLength(25);
  });

  it("refuses an upload whose body is over the limit before reading it, and stores nothing", async () => {
    const { sessionCookie, characterId } = await setUpCharacter("too-big@example.com");
    const storedFilesBefore = await countStoredFiles();
    const declaredBytes = 200 * 1024 * 1024;

    const uploadResponse = await callApi(`/api/entities/${characterId}/media`, {
      sessionCookie,
      formData: pngUploadOfSeveral(["one.png", "two.png"]),
      headers: { "Content-Length": String(declaredBytes) },
    });

    expect(uploadResponse.status).toBe(413);
    const errorBody = (await uploadResponse.json()) as { error: string };
    expect(errorBody.error).toContain("Nothing was uploaded");
    expect(await listGallery(sessionCookie, characterId)).toEqual([]);
    expect(await countStoredFiles()).toBe(storedFilesBefore);
  });

  it("saves nothing when a file fails to store partway through", async () => {
    const { sessionCookie, characterId } = await setUpCharacter("rollback@example.com");
    const storedFilesBefore = await countStoredFiles();

    const realPut = env.MEDIA.put.bind(env.MEDIA);
    let putCallCount = 0;
    vi.spyOn(env.MEDIA, "put").mockImplementation(((
      ...putArguments: Parameters<typeof realPut>
    ) => {
      putCallCount += 1;
      const isSecondFile = putCallCount === 2;
      if (isSecondFile) {
        throw new Error("simulated R2 failure");
      }
      return realPut(...putArguments);
    }) as typeof env.MEDIA.put);

    const uploadResponse = await callApi(`/api/entities/${characterId}/media`, {
      sessionCookie,
      formData: pngUploadOfSeveral(["one.png", "two.png", "three.png"]),
    });

    expect(uploadResponse.status).toBe(500);
    const errorBody = (await uploadResponse.json()) as { error: string };
    expect(errorBody.error).toContain("nothing was saved");
    expect(await listGallery(sessionCookie, characterId)).toEqual([]);
    // The first file did reach R2, and was taken back out again.
    expect(putCallCount).toBe(2);
    expect(await countStoredFiles()).toBe(storedFilesBefore);
  });
});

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
