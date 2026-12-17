// Waits until the local web dev server answers, so `bun run dev` (at the root) can start the desktop app
// only once there's a server for it to talk to. The address is the one in .env.development.
const WEB_DEV_SERVER_URL = "http://localhost:5180/api/auth/me";
const CHECK_EVERY_MILLISECONDS = 500;
const GIVE_UP_AFTER_MILLISECONDS = 120_000;

async function isWebServerUp() {
  try {
    // Any answer counts (signed out is a 401): it only has to be listening.
    await fetch(WEB_DEV_SERVER_URL);
    return true;
  } catch {
    return false;
  }
}

const startedAt = Date.now();
while (!(await isWebServerUp())) {
  const hasWaitedTooLong = Date.now() - startedAt > GIVE_UP_AFTER_MILLISECONDS;
  if (hasWaitedTooLong) {
    console.error(`The web dev server didn't start at ${WEB_DEV_SERVER_URL}.`);
    process.exit(1);
  }
  await Bun.sleep(CHECK_EVERY_MILLISECONDS);
}
