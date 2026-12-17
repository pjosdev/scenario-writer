import { DARK_THEME_COLOR, THEME_STORAGE_KEY } from "./theme-preference.ts";

// Inlined into the web app's <head> so the theme is applied before the page paints: someone using
// dark mode never sees a white flash. It's a string because it runs before any bundle loads.
// It does the same as applyThemePreference(readStoredThemePreference()) in theme-preference.ts,
// except that the web app is light unless dark (or "system") was chosen on this device.
export const THEME_BOOT_SCRIPT = `
(function applyStoredThemeBeforePaint() {
  var preference = "light";
  try {
    preference = window.localStorage.getItem("${THEME_STORAGE_KEY}") || "light";
  } catch (storageError) {}

  var shouldUseDarkTheme = preference === "dark";
  if (preference === "system") {
    shouldUseDarkTheme = window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  if (shouldUseDarkTheme) {
    document.documentElement.classList.add("dark");
    var themeColorTag = document.querySelector('meta[name="theme-color"]');
    if (themeColorTag) {
      themeColorTag.setAttribute("content", "${DARK_THEME_COLOR}");
    }
  }
})();
`;
