import "@workspace/ui/globals.css";
import { RouterProvider } from "@tanstack/react-router";
import {
  applyThemePreference,
  readStoredThemePreference,
} from "@workspace/ui/features/theme/theme-preference.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { router } from "./router";

// Apply the stored theme before the first render, so there's no flash of the wrong colours.
applyThemePreference(readStoredThemePreference());

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("index.html has no #root element");
}

createRoot(rootElement).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
