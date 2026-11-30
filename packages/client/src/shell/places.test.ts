import { afterEach, describe, expect, test } from "bun:test";
import {
  AUTH_PATH,
  isAuthPath,
  LOGOUT_PATH,
  parsePlace,
  placePath,
  rememberNext,
  safeNext,
  TABS,
  tabOf,
  tabPlace,
  takeNext,
  type Place,
} from "./places.ts";

const realStorage = globalThis.sessionStorage;

function store(initial: Record<string, string> = {}): Map<string, string> {
  const values = new Map(Object.entries(initial));
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
  });
  return values;
}

function brokenStorage(): void {
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: () => {
        throw new Error("storage is unavailable");
      },
      setItem: () => {
        throw new Error("storage is unavailable");
      },
      removeItem: () => {
        throw new Error("storage is unavailable");
      },
    },
  });
}

afterEach(() => {
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: realStorage,
  });
});

const ADDRESSES: readonly [string, Place][] = [
  ["/app", { kind: "templates" }],
  ["/app/templates", { kind: "templates" }],
  ["/app/templates/new", { kind: "template-new" }],
  ["/app/templates/abc", { kind: "template", id: "abc" }],
  ["/app/emails", { kind: "emails" }],
  ["/app/emails/abc", { kind: "email", id: "abc" }],
  ["/app/images", { kind: "images" }],
  ["/app/keys", { kind: "keys" }],
  ["/app/settings", { kind: "settings" }],
  ["/app/auth", { kind: "auth" }],
  ["/app/auth/logout", { kind: "logout" }],
];

const PLACES: readonly Place[] = [
  { kind: "auth" },
  { kind: "logout" },
  { kind: "templates" },
  { kind: "template-new" },
  { kind: "template", id: "abc" },
  { kind: "template", id: "a/b c" },
  { kind: "emails" },
  { kind: "email", id: "abc" },
  { kind: "email", id: "a/b c" },
  { kind: "images" },
  { kind: "keys" },
  { kind: "settings" },
];

describe("parsePlace", () => {
  for (const [address, expected] of ADDRESSES) {
    test(`${address} is ${expected.kind}`, () => {
      expect(parsePlace(address)).toEqual(expected);
    });

    test(`${address}/ is ${expected.kind}`, () => {
      expect(parsePlace(`${address}/`)).toEqual(expected);
    });
  }

  test("/app/ is the templates list", () => {
    expect(parsePlace("/app/")).toEqual({ kind: "templates" });
  });

  test("an unknown address under /app is the templates list", () => {
    expect(parsePlace("/app/whatever")).toEqual({ kind: "templates" });
  });

  test("an encoded id is decoded", () => {
    expect(parsePlace("/app/templates/a%2Fb%20c")).toEqual({ kind: "template", id: "a/b c" });
    expect(parsePlace("/app/emails/a%2Fb%20c")).toEqual({ kind: "email", id: "a/b c" });
  });
});

describe("placePath", () => {
  test("every kind writes its address", () => {
    expect(placePath({ kind: "templates" })).toBe("/app/templates");
    expect(placePath({ kind: "template-new" })).toBe("/app/templates/new");
    expect(placePath({ kind: "template", id: "abc" })).toBe("/app/templates/abc");
    expect(placePath({ kind: "template", id: "a/b c" })).toBe("/app/templates/a%2Fb%20c");
    expect(placePath({ kind: "emails" })).toBe("/app/emails");
    expect(placePath({ kind: "email", id: "abc" })).toBe("/app/emails/abc");
    expect(placePath({ kind: "email", id: "a/b c" })).toBe("/app/emails/a%2Fb%20c");
    expect(placePath({ kind: "images" })).toBe("/app/images");
    expect(placePath({ kind: "keys" })).toBe("/app/keys");
    expect(placePath({ kind: "settings" })).toBe("/app/settings");
    expect(placePath({ kind: "auth" })).toBe(AUTH_PATH);
    expect(placePath({ kind: "logout" })).toBe(LOGOUT_PATH);
  });

  test("every place survives the round trip", () => {
    for (const place of PLACES) {
      expect(parsePlace(placePath(place))).toEqual(place);
    }
  });
});

describe("tabs", () => {
  test("are in navigation order", () => {
    expect(TABS).toEqual(["templates", "emails", "images", "keys", "settings"]);
  });

  test("the templates screens belong to the templates tab", () => {
    expect(tabOf({ kind: "templates" })).toBe("templates");
    expect(tabOf({ kind: "template-new" })).toBe("templates");
    expect(tabOf({ kind: "template", id: "abc" })).toBe("templates");
  });

  test("the email screens belong to the emails tab", () => {
    expect(tabOf({ kind: "emails" })).toBe("emails");
    expect(tabOf({ kind: "email", id: "abc" })).toBe("emails");
  });

  test("the sign-in screens belong to no tab", () => {
    expect(tabOf({ kind: "auth" })).toBeNull();
    expect(tabOf({ kind: "logout" })).toBeNull();
  });

  test("each tab opens its first place", () => {
    expect(tabPlace("templates")).toEqual({ kind: "templates" });
    expect(tabPlace("emails")).toEqual({ kind: "emails" });
    expect(tabOf({ kind: "images" })).toBe("images");
    expect(tabPlace("images")).toEqual({ kind: "images" });
    expect(tabPlace("keys")).toEqual({ kind: "keys" });
    expect(tabPlace("settings")).toEqual({ kind: "settings" });
  });
});

describe("isAuthPath", () => {
  test("the sign-in screen and the way out are auth paths", () => {
    expect(isAuthPath("/app/auth")).toBe(true);
    expect(isAuthPath("/app/auth/logout")).toBe(true);
  });

  test("the rest of the app is not", () => {
    expect(isAuthPath("/app/authors")).toBe(false);
    expect(isAuthPath("/app/templates")).toBe(false);
  });
});

describe("safeNext", () => {
  test("keeps a path in the app with its query", () => {
    expect(safeNext("/app/emails/abc?from=keys")).toBe("/app/emails/abc?from=keys");
  });

  test("refuses another site, a protocol address, a similar prefix and the sign-in screen", () => {
    expect(safeNext("//evil.example")).toBe("/app/templates");
    expect(safeNext("https://evil.example/app")).toBe("/app/templates");
    expect(safeNext("/application")).toBe("/app/templates");
    expect(safeNext("/app/auth")).toBe("/app/templates");
  });

  test("nothing at all gives the templates list", () => {
    expect(safeNext(null)).toBe("/app/templates");
    expect(safeNext("")).toBe("/app/templates");
  });
});

describe("the next address", () => {
  test("is kept until it is read once", () => {
    store();
    rememberNext("/app/keys?created=1");
    expect(takeNext()).toBe("/app/keys?created=1");
    expect(takeNext()).toBe("/app/templates");
  });

  test("an unsafe address falls back to the templates list", () => {
    store();
    rememberNext("https://evil.example/app");
    expect(takeNext()).toBe("/app/templates");
  });

  test("without working storage the visitor lands on the templates list", () => {
    brokenStorage();
    rememberNext("/app/keys");
    expect(takeNext()).toBe("/app/templates");
  });
});
