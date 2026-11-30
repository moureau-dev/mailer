import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSite, type BuiltSite } from "./build.ts";

let outDir = "";
let secondDir = "";
let built: BuiltSite;
let rebuilt: BuiltSite;

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), "mailer-landing-build-"));
  secondDir = mkdtempSync(join(tmpdir(), "mailer-landing-rebuild-"));
  built = await buildSite({ outDir });
  rebuilt = await buildSite({ outDir: secondDir });
}, 120_000);

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
  rmSync(secondDir, { recursive: true, force: true });
});

const read = (dir: string, file: string) => readFileSync(join(dir, file), "utf8");

describe("the landing build", () => {
  test("writes both pages and every asset they name", () => {
    expect(built.pages).toEqual(["index.html", "not-invited/index.html"]);
    for (const page of built.pages) {
      expect(existsSync(join(outDir, page))).toBe(true);
      const named = [...read(outDir, page).matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)].map((match) => match[1]!);
      expect(named.length).toBeGreaterThanOrEqual(4);
      for (const path of named) expect(existsSync(join(outDir, path))).toBe(true);
    }
  });

  test("names every asset by a hash of its content, the same on a second build", () => {
    expect(built.assets.stylesheet).toMatch(/^\/assets\/landing-[a-z0-9]+\.css$/);
    expect(built.assets.icon).toMatch(/^\/assets\/icon-[a-z0-9]+\.svg$/);
    expect(built.assets.fonts).toHaveLength(2);
    for (const font of built.assets.fonts) expect(font).toMatch(/^\/assets\/Geist(?:Mono)?-Variable-[a-z0-9]+\.woff2$/);
    expect(rebuilt.assets).toEqual(built.assets);
    expect(rebuilt.pages).toEqual(built.pages);
  });

  test("the stylesheet points at the hashed fonts and holds the brand blue and no pink", () => {
    const css = read(outDir, built.assets.stylesheet);
    expect(css).not.toContain("#geist-sans");
    expect(css).not.toContain("#geist-mono");
    for (const font of built.assets.fonts) expect(css).toContain(`url("${font}")`);
    expect(css.toLowerCase()).toContain("#5ba4ff");
    for (const pink of ["fc51a6", "c2186f", "252 81 166", "194 24 111"]) {
      expect(css.toLowerCase()).not.toContain(pink);
    }
  });
});
