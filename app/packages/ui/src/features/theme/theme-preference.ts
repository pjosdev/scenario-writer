// Light, dark, or follow the system. Stored per device; the `dark` class on <html> switches the
// colours defined in styles/globals.css.

export type ThemePreference = "light" | "dark" | "system";

export const THEME_PREFERENCES: ThemePreference[] = ["light", "dark", "system"];

export const THEME_STORAGE_KEY = "theme-preference";

const DARK_MODE_QUERY = "(prefers-color-scheme: dark)";

// The page background in each theme (--background in styles/globals.css: white, neutral-950), for the
// phone's status bar (<meta name="theme-color">, web only).
export const LIGHT_THEME_COLOR = "#ffffff";
export const DARK_THEME_COLOR = "#0a0a0a";

function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

/**
 * The theme chosen on this device, or `fallback` when none is. The web app is light until one is chosen
 * (see theme-boot-script.ts); the desktop app follows the system.
 */
export function readStoredThemePreference(fallback: ThemePreference = "system"): ThemePreference {
  try {
    const storedValue = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemePreference(storedValue)) {
      return storedValue;
    }
  } catch {
    // Storage can be blocked (private windows, strict settings).
  }
  return fallback;
}

export function storeThemePreference(preference: ThemePreference) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Storage can be blocked. The preference then only lasts until the page reloads.
  }
}

export function getSystemDarkModeQuery() {
  return window.matchMedia(DARK_MODE_QUERY);
}

export function applyThemePreference(preference: ThemePreference) {
  let shouldUseDarkTheme = preference === "dark";
  if (preference === "system") {
    shouldUseDarkTheme = getSystemDarkModeQuery().matches;
  }
  document.documentElement.classList.toggle("dark", shouldUseDarkTheme);
  updateThemeColor(shouldUseDarkTheme);
}

/** Matches the phone's status bar to the theme. The desktop app has no theme-color tag. */
function updateThemeColor(shouldUseDarkTheme: boolean) {
  const themeColorTag = document.querySelector('meta[name="theme-color"]');
  if (!themeColorTag) {
    return;
  }
  let themeColor = LIGHT_THEME_COLOR;
  if (shouldUseDarkTheme) {
    themeColor = DARK_THEME_COLOR;
  }
  themeColorTag.setAttribute("content", themeColor);
}
