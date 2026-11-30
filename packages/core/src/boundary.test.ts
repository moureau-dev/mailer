import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { describe, expect, test } from "bun:test";

/**
 * Core is what scripts and the server both build on, so it must not reach back
 * into either of them. Scan every source file, since one transitive import is
 * enough to pull the server into a script.
 */

function sources(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...sources(path));
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) found.push(path);
  }
  return found;
}

function imports(text: string): string[] {
  return [...text.matchAll(/(?:from\s+|import\(\s*|import\s+)"([^"]+)"/g)].map((match) => match[1] ?? "");
}

/** Which groups each group may import from. Everything else is a layering break. */
const MAY_IMPORT: Record<string, string[]> = {
  types: [],
  platform: ["types"],
  rules: ["types"],
  mail: ["types", "platform", "rules"],
};

describe("core boundary", () => {
  test("core sources import nothing of ours but themselves", () => {
    const offenders = sources(import.meta.dir).filter((path) =>
      imports(readFileSync(path, "utf8")).some(
        (specifier) => specifier.startsWith("@mailer/") || specifier.startsWith("@moureau/mailer"),
      ),
    );
    expect(offenders).toEqual([]);
  });

  test("every source file belongs to a known group", () => {
    const strays = sources(import.meta.dir)
      .map((path) => relative(import.meta.dir, path))
      .filter((path) => !((path.split("/")[0] ?? "") in MAY_IMPORT));
    expect(strays).toEqual([]);
  });

  test("each group imports only from the groups it may", () => {
    const breaks: string[] = [];
    for (const path of sources(import.meta.dir)) {
      const own = relative(import.meta.dir, path).split("/")[0] ?? "";
      const allowed = MAY_IMPORT[own];
      if (!allowed) continue;
      for (const specifier of imports(readFileSync(path, "utf8"))) {
        if (!specifier.startsWith(".")) continue;
        const target = normalize(join(dirname(relative(import.meta.dir, path)), specifier)).split("/")[0] ?? "";
        if (target !== own && target in MAY_IMPORT && !allowed.includes(target)) {
          breaks.push(`${relative(import.meta.dir, path)} -> ${specifier}`);
        }
      }
    }
    expect(breaks).toEqual([]);
  });

  test("rules read nothing and write nothing, so they stay easy to test", () => {
    const dir = join(import.meta.dir, "rules");
    const offenders = (statSync(dir, { throwIfNoEntry: false }) ? sources(dir) : []).filter((path) =>
      imports(readFileSync(path, "utf8")).some(
        (specifier) => specifier.startsWith("node:") || specifier === "bun" || specifier.startsWith("bun:"),
      ),
    );
    expect(offenders).toEqual([]);
  });
});
