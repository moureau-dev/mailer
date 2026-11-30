export type Theme = "dark" | "light" | "system";

/** The localStorage key of the saved theme choice. */
export const THEME_KEY = "mailer.theme";

const THEME_COLORS: Record<"dark" | "light", string> = {
  dark: "#080808",
  light: "#f7f8f7",
};

/** The saved choice, defaulting to dark. */
export function readTheme(): Theme {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === "light" || value === "system" ? value : "dark";
  } catch {
    return "dark";
  }
}

/** Whether a theme choice paints the dark colours, given the system preference. */
export function isDark(value: Theme, prefersDark: boolean): boolean {
  return value === "dark" || (value === "system" && prefersDark);
}

/** Paints the chosen theme and the browser colour that goes with it. */
export function applyTheme(value: Theme): void {
  if (typeof document === "undefined") return;
  const prefersDark =
    typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = isDark(value, prefersDark);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.classList.toggle("light", !dark);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", dark ? THEME_COLORS.dark : THEME_COLORS.light);
}

/** Saves the choice and applies it at once. */
export function saveTheme(value: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, value);
  } catch {
    // Storage can be unavailable; the choice still applies to this page.
  }
  applyTheme(value);
}

if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (readTheme() === "system") applyTheme("system");
  });
}
