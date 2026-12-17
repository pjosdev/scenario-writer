// Random tokens and hashing for sessions and agent tokens.
export const textEncoder = new TextEncoder();

function toBase64(bytes: ArrayBuffer | Uint8Array) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

export function toBase64Url(bytes: ArrayBuffer) {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 32 random bytes, base64url. Used for session cookies and agent tokens. */
export function randomToken() {
  const randomBytes = crypto.getRandomValues(new Uint8Array(32));
  return toBase64Url(randomBytes.buffer);
}

/** Only hashes of tokens are stored, so a leaked database can't be used to log in. */
export async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(text));
  const digestBytes = [...new Uint8Array(digest)];
  return digestBytes.map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
