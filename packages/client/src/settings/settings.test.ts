import { describe, expect, test } from "bun:test";
import { THEME_OPTIONS, themeOption } from "./settings.ts";

describe("THEME_OPTIONS", () => {
  test("holds dark, light and system once each in that order", () => {
    expect(THEME_OPTIONS.map((option) => option.value)).toEqual(["dark", "light", "system"]);
  });

  test("gives every option a label and a line of help", () => {
    for (const option of THEME_OPTIONS) {
      expect(option.label.trim().length).toBeGreaterThan(0);
      expect(option.help.trim().length).toBeGreaterThan(0);
    }
  });

  test("carries the help lines the screen shows", () => {
    expect(THEME_OPTIONS.map((option) => option.help)).toEqual([
      "The default.",
      "For bright rooms.",
      "Follows your device.",
    ]);
  });
});

describe("themeOption", () => {
  test("returns the matching option for each theme", () => {
    for (const option of THEME_OPTIONS) {
      expect(themeOption(option.value)).toBe(option);
    }
  });
});
