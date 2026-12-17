// Override the build target with MAIN_VITE_SERVER_URL when self-hosting.
function readServerUrl() {
  const override = import.meta.env.MAIN_VITE_SERVER_URL;
  if (override) return override;
  if (import.meta.env.MODE === "development") return "http://localhost:5180";
  if (import.meta.env.MODE === "staging") return "https://staging.writer.pjos.dev";
  return "https://writer.pjos.dev";
}

export const SERVER_ORIGIN = new URL(readServerUrl()).origin;

export function serverUrlFor(path: string) {
  return `${SERVER_ORIGIN}${path}`;
}
