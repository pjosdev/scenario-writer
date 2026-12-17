import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";

// Three builds: the main process (Node), the preload script (the only bridge between the two), and
// the renderer (the React app from packages/ui, same as the web app). React Compiler is on, as on web.
// The preload is built as CommonJS: Electron only runs ES module preloads with the sandbox off,
// and the window keeps the sandbox on.
export default defineConfig({
  main: {},
  preload: {
    build: {
      rolldownOptions: {
        output: { format: "cjs", entryFileNames: "[name].cjs" },
      },
    },
  },
  renderer: {
    // Its own port, so it can run next to the web app (5180) and prototype 01 (5173).
    server: { port: 5181 },
    plugins: [tailwindcss(), react(), babel({ presets: [reactCompilerPreset()] })],
  },
});
