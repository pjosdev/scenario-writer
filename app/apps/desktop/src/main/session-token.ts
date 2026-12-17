// The desktop session token (from POST /api/auth/token). It's kept encrypted with Electron's safeStorage
// (the macOS Keychain, or the OS's equivalent) in the app's data folder, one file per server, so a local
// build's sign-in never gets sent to production.
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { app, safeStorage } from "electron";

import { SERVER_ORIGIN } from "./server";

// Read from disk once, then kept here. null means signed out.
let sessionToken: string | null | undefined = undefined;

function tokenFilePath() {
  const serverHost = new URL(SERVER_ORIGIN).host;
  const safeServerHost = serverHost.replaceAll(/[^a-z0-9.-]/gi, "-");
  return join(app.getPath("userData"), `session-token-${safeServerHost}`);
}

export async function readSessionToken() {
  if (sessionToken !== undefined) {
    return sessionToken;
  }
  sessionToken = await readTokenFile();
  return sessionToken;
}

async function readTokenFile() {
  const canEncrypt = await safeStorage.isAsyncEncryptionAvailable();
  if (!canEncrypt) {
    return null;
  }
  try {
    const encryptedToken = await readFile(tokenFilePath());
    const decryption = await safeStorage.decryptStringAsync(encryptedToken);
    // The OS changed its key: store the token again under the new one.
    if (decryption.shouldReEncrypt) {
      await writeTokenFile(decryption.result);
    }
    return decryption.result;
  } catch {
    // No file yet (never signed in), or it can't be decrypted any more: signed out either way.
    return null;
  }
}

/** Keeps the token for this run, and on disk when the OS can encrypt it (otherwise you sign in each run). */
export async function saveSessionToken(token: string) {
  sessionToken = token;
  const canEncrypt = await safeStorage.isAsyncEncryptionAvailable();
  if (!canEncrypt) {
    return;
  }
  await writeTokenFile(token);
}

async function writeTokenFile(token: string) {
  const encryptedToken = await safeStorage.encryptStringAsync(token);
  await writeFile(tokenFilePath(), encryptedToken, { mode: 0o600 });
}

export async function clearSessionToken() {
  sessionToken = null;
  await rm(tokenFilePath(), { force: true });
}
