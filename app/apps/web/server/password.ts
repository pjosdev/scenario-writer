// Password hashing, shared by the Worker and the local scripts (no Worker-only imports).
// Workers caps PBKDF2 at 100k iterations.
import { textEncoder } from "./tokens";

const ITERATIONS = 100_000;

function toBase64(bytes: ArrayBuffer | Uint8Array) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

function fromBase64(base64: string) {
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

/** Compares every byte, so the time taken doesn't reveal where two hashes differ. */
function constantTimeEqual(first: Uint8Array, second: Uint8Array) {
  if (first.length !== second.length) {
    return false;
  }
  let difference = 0;
  for (let i = 0; i < first.length; i++) {
    difference |= (first[i] ?? 0) ^ (second[i] ?? 0);
  }
  return difference === 0;
}

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey("raw", textEncoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const derivedBits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    256,
  );
  return new Uint8Array(derivedBits);
}

/** Format: pbkdf2$<iterations>$<salt b64>$<hash b64>. */
export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [scheme, iterations, salt, hash] = stored.split("$");
  if (scheme !== "pbkdf2" || !iterations || !salt || !hash) {
    return false;
  }
  const hashOfAttempt = await pbkdf2(password, fromBase64(salt), Number(iterations));
  return constantTimeEqual(hashOfAttempt, fromBase64(hash));
}
