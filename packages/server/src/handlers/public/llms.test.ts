import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call, mount, testDeps } from "../../testing.ts";
import { handlers } from "./llms.ts";

const directories: string[] = [];

afterAll(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true });
});

function setup(text: string | null) {
  const directory = mkdtempSync(join(tmpdir(), "mailer-llms-"));
  directories.push(directory);
  const path = join(directory, "llms.txt");
  if (text !== null) writeFileSync(path, text);
  const deps = testDeps({ paths: { landing: "", client: "", llms: path } });
  return { path, app: mount(handlers(deps)) };
}

describe("the llms.txt route", () => {
  test("answers the file's text with the text headers", async () => {
    const { app } = setup("# Mailer\n\nThe reference guide.\n");
    const response = await call(app, { path: "/llms.txt" });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("# Mailer\n\nThe reference guide.\n");
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("public, max-age=300");
  });

  test("reads the file once and keeps it for later requests", async () => {
    const { path, app } = setup("the first text");
    expect(await (await call(app, { path: "/llms.txt" })).text()).toBe("the first text");

    writeFileSync(path, "the second text");

    expect(await (await call(app, { path: "/llms.txt" })).text()).toBe("the first text");
  });

  test("a missing file is 404 NOT_FOUND, and a file that appears later is served", async () => {
    const { path, app } = setup(null);

    const missing = await call(app, { path: "/llms.txt" });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "not found", code: "NOT_FOUND" });

    writeFileSync(path, "now it exists");

    const found = await call(app, { path: "/llms.txt" });
    expect(found.status).toBe(200);
    expect(await found.text()).toBe("now it exists");
  });
});
