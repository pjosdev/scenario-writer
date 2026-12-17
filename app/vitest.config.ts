import { defineConfig } from "vitest/config";

// Each workspace has its own vitest.config.ts (Node for shared code, the Workers runtime for the API).
export default defineConfig({
  test: {
    projects: ["packages/*", "apps/*"],
  },
});
