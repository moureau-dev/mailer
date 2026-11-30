import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call, mount, testDeps } from "../../testing.ts";
import { handlers } from "./site.ts";

const LANDING = "<h1>Mailer sends email</h1>";
const NOT_INVITED = "<h1>This account is not on the invite list</h1>";
const CLIENT = '<div id="root"></div><script src="/app/assets/index-def456.js"></script>';
const STYLE = "body{color:#111}";
const SCRIPT = "console.log('mailer')";

let root = "";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "mailer-site-handlers-"));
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
  writeFileSync(join(client, "fonts", "Geist-Variable.woff2"), "woff2-bytes");
  writeFileSync(join(client, "icon.svg"), "<svg></svg>");
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function setup() {
  const deps = testDeps({
    paths: {
      landing: join(root, "landing"),
      client: join(root, "client"),
      llms: join(root, "llms.txt"),
    },
  });
  return mount(handlers(deps));
}

describe("the public site routes", () => {
  test("each site address answers the right file", async () => {
    const app = setup();
    for (const [path, body] of [
      ["/", LANDING],
      ["/not-invited", NOT_INVITED],
      ["/assets/landing-abc123.css", STYLE],
      ["/app", CLIENT],
      ["/app/templates/x", CLIENT],
      ["/app/assets/index-def456.js", SCRIPT],
    ] as const) {
      const response = await call(app, { path });
      expect(response.status).toBe(200);
      expect(await response.text()).toBe(body);
    }
  });

  test("a missing asset is 404 NOT_FOUND", async () => {
    const response = await call(setup(), { path: "/assets/nope.css" });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not found", code: "NOT_FOUND" });
  });

  test("none of the site routes needs a session", async () => {
    const app = setup();
    for (const path of ["/", "/not-invited", "/app", "/app/templates/x", "/assets/landing-abc123.css"]) {
      expect((await call(app, { path })).status).toBe(200);
    }
  });
});
