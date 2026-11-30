import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SitePaths } from "../../types.ts";
import { siteResponse } from "./site.ts";

const LANDING = "<h1>Mailer sends email</h1>";
const NOT_INVITED = "<h1>This account is not on the invite list</h1>";
const CLIENT = '<div id="root"></div><script src="/app/assets/index-def456.js"></script>';
const STYLE = "body{color:#111}";
const SCRIPT = "console.log('mailer')";
const FONT = "woff2-bytes";
const ICON = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
const SECRET = "never serve this";

const FOREVER = "public, max-age=31536000, immutable";
const SHORT = "public, max-age=3600";
const PAGE = "no-cache";
const HTML = "text/html; charset=utf-8";

let root = "";
let paths: SitePaths;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "mailer-site-"));
  const landing = join(root, "landing");
  const client = join(root, "client");
  mkdirSync(join(landing, "assets"), { recursive: true });
  mkdirSync(join(landing, "not-invited"), { recursive: true });
  mkdirSync(join(client, "fonts"), { recursive: true });
  writeFileSync(join(landing, "index.html"), LANDING);
  writeFileSync(join(landing, "not-invited", "index.html"), NOT_INVITED);
  writeFileSync(join(landing, "assets", "landing-abc123.css"), STYLE);
  writeFileSync(join(client, "index.html"), CLIENT);
  writeFileSync(join(client, "index-def456.js"), SCRIPT);
  writeFileSync(join(client, "fonts", "Geist-Variable.woff2"), FONT);
  writeFileSync(join(client, "icon.svg"), ICON);
  writeFileSync(join(root, "secret.txt"), SECRET);
  paths = { landing, client, llms: join(root, "llms.txt") };
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function get(pathname: string): Promise<Response | null> {
  return siteResponse({ pathname, paths });
}

async function found(pathname: string): Promise<Response> {
  const response = await get(pathname);
  if (response === null) throw new Error(`${pathname} was not answered`);
  return response;
}

describe("the landing pages", () => {
  test("the landing page is the landing index, fresh after every deploy", async () => {
    const response = await found("/");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(LANDING);
    expect(response.headers.get("content-type")).toBe(HTML);
    expect(response.headers.get("cache-control")).toBe(PAGE);
  });

  test("the not invited page is served with or without a trailing slash", async () => {
    for (const pathname of ["/not-invited", "/not-invited/"]) {
      const response = await found(pathname);
      expect(await response.text()).toBe(NOT_INVITED);
      expect(response.headers.get("content-type")).toBe(HTML);
      expect(response.headers.get("cache-control")).toBe(PAGE);
    }
  });

  test("a hashed landing asset is cached for a year", async () => {
    const response = await found("/assets/landing-abc123.css");
    expect(await response.text()).toBe(STYLE);
    expect(response.headers.get("content-type")).toStartWith("text/css");
    expect(response.headers.get("cache-control")).toBe(FOREVER);
  });

  test("a landing page that has not been built is null", async () => {
    const empty = join(root, "empty-landing");
    mkdirSync(empty);
    expect(await siteResponse({ pathname: "/", paths: { ...paths, landing: empty } })).toBeNull();
  });
});

describe("the client under /app", () => {
  test("a bundle at the top of the client's dist is cached for a year", async () => {
    const response = await found("/app/assets/index-def456.js");
    expect(await response.text()).toBe(SCRIPT);
    expect(response.headers.get("content-type")).toContain("javascript");
    expect(response.headers.get("cache-control")).toBe(FOREVER);
  });

  test("a font is cached for a year", async () => {
    const response = await found("/app/fonts/Geist-Variable.woff2");
    expect(await response.text()).toBe(FONT);
    expect(response.headers.get("content-type")).toBe("font/woff2");
    expect(response.headers.get("cache-control")).toBe(FOREVER);
  });

  test("the icon gets a short cache", async () => {
    const response = await found("/app/icon.svg");
    expect(await response.text()).toBe(ICON);
    expect(response.headers.get("content-type")).toBe("image/svg+xml");
    expect(response.headers.get("cache-control")).toBe(SHORT);
  });

  test("/app and every place under it get the client's page", async () => {
    for (const pathname of [
      "/app",
      "/app/",
      "/app/templates",
      "/app/templates/abc/edit",
      "/app/index.html",
    ]) {
      const response = await found(pathname);
      expect(await response.text()).toBe(CLIENT);
      expect(response.headers.get("content-type")).toBe(HTML);
      expect(response.headers.get("cache-control")).toBe(PAGE);
    }
  });

  test("the client page is null when the client has not been built", async () => {
    const empty = join(root, "empty-client");
    mkdirSync(empty);
    expect(await siteResponse({ pathname: "/app", paths: { ...paths, client: empty } })).toBeNull();
  });
});

describe("missing files", () => {
  test("a missing landing asset is null, never the app page", async () => {
    expect(await get("/assets/nope.css")).toBeNull();
  });

  test("a missing client asset or font is null, never the app page", async () => {
    expect(await get("/app/assets/nope.js")).toBeNull();
    expect(await get("/app/fonts/nope.woff2")).toBeNull();
  });

  test("an address that names no file is null, never the app page", async () => {
    expect(await get("/assets/")).toBeNull();
    expect(await get("/app/assets/")).toBeNull();
    expect(await get("/app/fonts/")).toBeNull();
  });
});

describe("names that leave their folder", () => {
  test("each is null and the file beside the folders never comes back", async () => {
    for (const pathname of [
      "/assets/..%2Findex.html",
      "/assets/%2e%2e%2findex.html",
      "/app/assets/..%2F..%2Fsecret.txt",
      "/app/fonts/../../secret.txt",
      "/assets/.hidden",
      "/assets/a%00b",
    ]) {
      const response = await get(pathname);
      expect(response).toBeNull();
    }
    expect(await get("/assets/%E0%A4%A")).toBeNull();
  });
});

describe("addresses that are not the site's", () => {
  test("they are left to the API", async () => {
    for (const pathname of ["/api/me", "/v1/emails", "/health", "/llms.txt", "/other"]) {
      expect(await get(pathname)).toBeNull();
    }
  });
});
