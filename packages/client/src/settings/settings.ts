import type { Theme } from "../theme/index.ts";

const DARK = { value: "dark", label: "Dark", help: "The default." } as const;
const LIGHT = { value: "light", label: "Light", help: "For bright rooms." } as const;
const SYSTEM = { value: "system", label: "System", help: "Follows your device." } as const;

/** The theme choices in the order the screen shows them, each with its label and a line of help. */
export const THEME_OPTIONS: readonly { value: Theme; label: string; help: string }[] = [DARK, LIGHT, SYSTEM];

/** The option for a theme. */
export function themeOption(theme: Theme): { value: Theme; label: string; help: string } {
  switch (theme) {
    case "dark":
      return DARK;
    case "light":
      return LIGHT;
    case "system":
      return SYSTEM;
  }
}
