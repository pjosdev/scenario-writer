import { Button } from "@workspace/ui/components/ui/button";
import { MonitorIcon, MoonIcon, SunIcon, type LucideIcon } from "lucide-react";

import { THEME_PREFERENCES, type ThemePreference } from "./theme-preference.ts";
import { useThemePreference } from "./use-theme-preference.ts";

const THEME_OPTION_LABELS: Record<ThemePreference, string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

const THEME_OPTION_ICONS: Record<ThemePreference, LucideIcon> = {
  light: SunIcon,
  dark: MoonIcon,
  system: MonitorIcon,
};

/** Light / Dark / System buttons. */
export function ThemeSwitcher() {
  const { preference, setPreference } = useThemePreference();

  return (
    <div role="radiogroup" aria-label="Theme" className="flex gap-2">
      {THEME_PREFERENCES.map((option) => (
        <ThemeOptionButton
          key={option}
          option={option}
          isSelected={option === preference}
          onSelect={setPreference}
        />
      ))}
    </div>
  );
}

type ThemeOptionButtonProps = {
  option: ThemePreference;
  isSelected: boolean;
  onSelect: (option: ThemePreference) => void;
};

function ThemeOptionButton({ option, isSelected, onSelect }: ThemeOptionButtonProps) {
  const OptionIcon = THEME_OPTION_ICONS[option];

  let variant: "default" | "outline" = "outline";
  if (isSelected) {
    variant = "default";
  }

  return (
    <Button
      role="radio"
      aria-checked={isSelected}
      variant={variant}
      onClick={() => onSelect(option)}
    >
      <OptionIcon />
      {THEME_OPTION_LABELS[option]}
    </Button>
  );
}
