import { useEffect, useState } from "react";

import { usePlatform } from "../app/app-providers.tsx";
import {
  applyThemePreference,
  getSystemDarkModeQuery,
  readStoredThemePreference,
  storeThemePreference,
  type ThemePreference,
} from "./theme-preference.ts";

/** The current theme preference, and a setter that stores and applies a new one. */
export function useThemePreference() {
  const platform = usePlatform();
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    readStoredThemePreference(defaultThemeFor(platform.kind)),
  );

  useEffect(() => {
    applyThemePreference(preference);

    const followsSystem = preference === "system";
    if (!followsSystem) {
      return;
    }

    // When following the system, switch as soon as the system switches.
    const systemDarkModeQuery = getSystemDarkModeQuery();
    function handleSystemDarkModeChange() {
      applyThemePreference("system");
    }
    systemDarkModeQuery.addEventListener("change", handleSystemDarkModeChange);
    return () => {
      systemDarkModeQuery.removeEventListener("change", handleSystemDarkModeChange);
    };
  }, [preference]);

  function setPreference(newPreference: ThemePreference) {
    storeThemePreference(newPreference);
    setPreferenceState(newPreference);
  }

  return { preference, setPreference };
}

/** The web app is light until a theme is chosen; the desktop app follows the system. */
function defaultThemeFor(platformKind: "web" | "desktop"): ThemePreference {
  if (platformKind === "web") {
    return "light";
  }
  return "system";
}
