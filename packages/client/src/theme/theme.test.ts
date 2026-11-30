import { afterEach, describe, expect, test } from "bun:test";
import { isDark, readTheme, saveTheme, THEME_KEY } from "./theme.ts";

const realStorage = globalThis.localStorage;

function store(initial: Record<string, string> = {}): Map<string, string> {
  const values = new Map(Object.entries(initial));
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
  });
  return values;
}

afterEach(() => {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: realStorage,
  });
});

describe("isDark", () => {
  test("dark and light ignore the system preference", () => {
    expect(isDark("dark", false)).toBe(true);
    expect(isDark("dark", true)).toBe(true);
    expect(isDark("light", true)).toBe(false);
    expect(isDark("light", false)).toBe(false);
  });

  test("system follows the system preference", () => {
    expect(isDark("system", true)).toBe(true);
    expect(isDark("system", false)).toBe(false);
  });
});

describe("the saved theme", () => {
  test("defaults to dark when nothing is stored or the value is unknown", () => {
    store();
    expect(readTheme()).toBe("dark");
    store({ [THEME_KEY]: "purple" });
    expect(readTheme()).toBe("dark");
  });

  test("reads light and system back", () => {
    store({ [THEME_KEY]: "light" });
    expect(readTheme()).toBe("light");
    store({ [THEME_KEY]: "system" });
    expect(readTheme()).toBe("system");
  });

  test("saveTheme writes the choice", () => {
    const values = store();
    saveTheme("light");
    expect(values.get(THEME_KEY)).toBe("light");
    expect(readTheme()).toBe("light");
  });
});
