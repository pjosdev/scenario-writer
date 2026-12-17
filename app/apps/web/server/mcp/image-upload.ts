// upload_image reads its image from a URL (the server downloads it) or from base64 data.
import type { ToolArguments } from "./mcp-context";

const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const TOO_LARGE_MESSAGE = "That image is over 50MB.";
const MAX_FILENAME_LENGTH = 200;

/** The bytes of an image read from a URL or base64, before any checks. */
type DownloadedImage = {
  bytes: Uint8Array<ArrayBuffer>;
  mime: string;
  // The file name from a URL's last path segment, still percent-encoded: it's only decoded when the
  // agent didn't pass a filename. Empty for base64 data.
  encodedFilenameFromSource: string;
};

type ImageError = { error: string };

/** The image to upload, from toolArguments.url or toolArguments.data, or an error message. Images only. */
export async function readImage(
  toolArguments: ToolArguments,
): Promise<{ file: File } | ImageError> {
  let filename = "";
  if (typeof toolArguments.filename === "string") {
    filename = toolArguments.filename.trim();
  }

  let readResult: DownloadedImage | ImageError;
  if (typeof toolArguments.url === "string" && toolArguments.url !== "") {
    readResult = await downloadImage(toolArguments.url);
  } else if (typeof toolArguments.data === "string" && toolArguments.data !== "") {
    readResult = decodeBase64Image(toolArguments.data);
  } else {
    return { error: "Pass url or data." };
  }
  if ("error" in readResult) {
    return readResult;
  }

  const { bytes } = readResult;
  let mime = readResult.mime;
  if (filename === "") {
    filename = decodeURIComponent(readResult.encodedFilenameFromSource);
  }

  if (bytes.length > MAX_IMAGE_BYTES) {
    return { error: TOO_LARGE_MESSAGE };
  }

  // Trust the bytes over a missing or generic Content-Type.
  if (!mime.startsWith("image/")) {
    mime = sniffImageType(bytes) ?? mime;
  }
  if (!mime.startsWith("image/")) {
    let mimeNote = "";
    if (mime !== "") {
      mimeNote = ` (${mime})`;
    }
    return { error: `That isn't an image${mimeNote}. Only images can be uploaded here.` };
  }

  const hasExtension = /\.[A-Za-z0-9]{1,10}$/.test(filename);
  if (filename === "" || !hasExtension) {
    const baseName = filename === "" ? "image" : filename;
    filename = `${baseName}.${extensionForMime(mime)}`;
  }

  const file = new File([bytes], filename.slice(0, MAX_FILENAME_LENGTH), { type: mime });
  return { file };
}

/** "image/jpeg" -> "jpg", "image/svg+xml" -> "svg", "image/png" -> "png". */
function extensionForMime(mime: string) {
  const subtype = mime.split("/")[1] ?? "";
  return subtype.replace("jpeg", "jpg").replace("svg+xml", "svg");
}

async function downloadImage(rawUrl: string): Promise<DownloadedImage | ImageError> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { error: "url isn't a valid URL." };
  }

  const isHttp = url.protocol === "https:" || url.protocol === "http:";
  if (!isHttp) {
    return { error: "url must be http(s)." };
  }

  const response = await fetch(url, { redirect: "follow" }).catch(() => null);
  if (!response) {
    return { error: `Couldn't download ${url.href}.` };
  }
  if (!response.ok) {
    return { error: `Couldn't download ${url.href} (HTTP ${response.status}).` };
  }

  const declaredLength = Number(response.headers.get("content-length"));
  if (declaredLength > MAX_IMAGE_BYTES) {
    return { error: TOO_LARGE_MESSAGE };
  }

  const bytes = new Uint8Array(await response.arrayBuffer());

  let mime = "";
  const contentType = response.headers.get("content-type");
  if (contentType !== null) {
    mime = (contentType.split(";")[0] ?? "").trim();
  }

  const lastPathSegment = url.pathname.split("/").pop() ?? "";
  return { bytes, mime, encodedFilenameFromSource: lastPathSegment };
}

// "data:image/png;base64,AAAA" (the mime type is optional), or bare base64.
const DATA_URL = /^data:([^;,]+)?(?:;base64)?,(.*)$/s;

function decodeBase64Image(data: string): DownloadedImage | ImageError {
  let mime = "";
  let base64 = data;

  const dataUrlMatch = data.match(DATA_URL);
  if (dataUrlMatch) {
    if (dataUrlMatch[1]) {
      mime = dataUrlMatch[1];
    }
    base64 = dataUrlMatch[2] ?? "";
  }

  let bytes: Uint8Array<ArrayBuffer>;
  try {
    const binary = atob(base64.replace(/\s+/g, ""));
    bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return { error: "data isn't valid base64." };
  }

  return { bytes, mime, encodedFilenameFromSource: "" };
}

/** True if `bytes` has exactly `signature` starting at `offset`. */
function hasBytesAt(bytes: Uint8Array, offset: number, signature: number[]) {
  return signature.every((expectedByte, index) => bytes[offset + index] === expectedByte);
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const GIF_SIGNATURE = [0x47, 0x49, 0x46, 0x38]; // "GIF8"
const RIFF_SIGNATURE = [0x52, 0x49, 0x46, 0x46]; // "RIFF"
const WEBP_SIGNATURE = [0x57, 0x45, 0x42, 0x50]; // "WEBP", at byte 8 of a RIFF file
const FTYP_SIGNATURE = [0x66, 0x74, 0x79, 0x70]; // "ftyp", at byte 4 of an ISO media file

/** Image type from the first bytes, for URLs that send no (or a generic) Content-Type and for base64. */
function sniffImageType(bytes: Uint8Array) {
  if (hasBytesAt(bytes, 0, PNG_SIGNATURE)) {
    return "image/png";
  }
  if (hasBytesAt(bytes, 0, JPEG_SIGNATURE)) {
    return "image/jpeg";
  }
  if (hasBytesAt(bytes, 0, GIF_SIGNATURE)) {
    return "image/gif";
  }
  if (hasBytesAt(bytes, 0, RIFF_SIGNATURE) && hasBytesAt(bytes, 8, WEBP_SIGNATURE)) {
    return "image/webp";
  }
  if (hasBytesAt(bytes, 4, FTYP_SIGNATURE)) {
    const brand = String.fromCharCode(...bytes.slice(8, 12));
    if (brand === "avif" || brand === "avis") {
      return "image/avif";
    }
  }
  return undefined;
}
