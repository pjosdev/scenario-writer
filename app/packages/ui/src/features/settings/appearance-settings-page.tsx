import { ThemeSwitcher } from "../theme/theme-switcher.tsx";
import { SettingsGroup, SettingsPage } from "./settings-layout.tsx";

/** Settings > Appearance: light, dark or follow the system. */
export function AppearanceSettingsPage() {
  return (
    <SettingsPage title="Appearance" description="How Scenario Writer looks on this device.">
      <SettingsGroup
        title="Theme"
        description="System follows your computer's light or dark setting."
      >
        <ThemeSwitcher />
      </SettingsGroup>
    </SettingsPage>
  );
}
