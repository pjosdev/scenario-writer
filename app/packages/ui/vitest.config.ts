import { defineProject } from "vitest/config";

// Plain helpers only, in Node. Component tests (TipTap needs a real DOM) will use browser mode.
export default defineProject({
  test: {
    name: "ui",
    environment: "node",
  },
});
