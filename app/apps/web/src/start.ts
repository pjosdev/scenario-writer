import { createStart } from "@tanstack/react-start";

// The app is signed-in only and shares its pages with the desktop app, so pages render in the
// browser: the server only sends the HTML shell.
export const startInstance = createStart(() => ({
  defaultSsr: false,
}));
