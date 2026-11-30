import { describe, expect, test } from "bun:test";
import { MAX_IMAGE_BYTES } from "@mailer/core/types";
import { sessionContext } from "../../middlewares";
import { ANA, call, mount, SESSIONS, testDeps, type TestDeps } from "../../testing.ts";
import { handlers } from "./images.ts";

const LOGO = { filename: "Company Logo.PNG", mimeType: "image/png", sizeBytes: 2_048, width: 600, height: 200 };

function setup() {
  const deps = testDeps();
  return { deps, app: mount(handlers({ deps, session: sessionContext(deps) })) };
}

type App = ReturnType<typeof setup>["app"];

/** One text field of a JSON answer's object, read without trusting its shape. */
function text(body: unknown, ...path: string[]): string {
  let value: unknown = body;
  for (const key of path) value = value !== null && typeof value === "object" ? Reflect.get(value, key) : undefined;
  if (typeof value !== "string") throw new Error(`the answer has no text at ${path.join(".")}`);
  return value;
}

/** A whole upload through the routes: prepare, the browser's PUT, confirm. Returns the image's id and address. */
async function upload({ app, deps, request = LOGO }: { app: App; deps: TestDeps; request?: typeof LOGO }) {
  const prepared = await call(app, { method: "POST", path: "/api/images", bearer: SESSIONS.ana, body: request });
  expect(prepared.status).toBe(200);
  const body: unknown = await prepared.json();
  const id = text(body, "image", "id");
  const url = text(body, "image", "url");
  deps.storage.put({ url, mimeType: request.mimeType, sizeBytes: request.sizeBytes });
  const confirmed = await call(app, { method: "POST", path: `/api/images/${id}/confirm`, bearer: SESSIONS.ana });
  expect(confirmed.status).toBe(200);
  return { id, url };
}

describe("the gallery routes", () => {
  test("every route refuses a caller with no session, and one who is not invited", async () => {
    const { app } = setup();
    const routes = [
      { method: "GET", path: "/api/images" },
      { method: "POST", path: "/api/images" },
      { method: "POST", path: "/api/images/x/confirm" },
      { method: "GET", path: "/api/images/x" },
      { method: "PATCH", path: "/api/images/x" },
      { method: "DELETE", path: "/api/images/x" },
    ];
    for (const route of routes) {
      const anonymous = await call(app, route);
      expect(`${route.method} ${route.path} ${anonymous.status}`).toBe(`${route.method} ${route.path} 401`);
      const uninvited = await call(app, { ...route, bearer: SESSIONS.bob });
      expect(`${route.method} ${route.path} ${uninvited.status}`).toBe(`${route.method} ${route.path} 403`);
      expect(await uninvited.json()).toMatchObject({ code: "NOT_INVITED" });
    }
  });

  test("preparing an upload asks storage as the caller and answers with where to send the bytes", async () => {
    const { app, deps } = setup();
    const response = await call(app, { method: "POST", path: "/api/images", bearer: SESSIONS.ana, body: LOGO });
    expect(response.status).toBe(200);

    const ticket = deps.storage.tickets[0];
    expect(ticket).toMatchObject({ sessionId: SESSIONS.ana, filename: "company-logo.png", mimeType: "image/png" });
    expect(await response.json()).toMatchObject({
      uploadUrl: ticket?.uploadUrl,
      image: {
        url: ticket?.publicUrl,
        filename: "company-logo.png",
        status: "pending",
        width: 600,
        height: 200,
        uploadedBy: ANA.email,
      },
    });
  });

  test("a prepared upload is not listed until it is confirmed", async () => {
    const { app, deps } = setup();
    const prepared = await call(app, { method: "POST", path: "/api/images", bearer: SESSIONS.ana, body: LOGO });
    const body: unknown = await prepared.json();
    const listed = async () => (await call(app, { path: "/api/images", bearer: SESSIONS.ana })).json();
    expect(await listed()).toMatchObject({ total: 0, items: [] });

    // Confirming before the bytes arrive is refused, and can be tried again.
    const id = text(body, "image", "id");
    const early = await call(app, { method: "POST", path: `/api/images/${id}/confirm`, bearer: SESSIONS.ana });
    expect(early.status).toBe(409);
    expect(await early.json()).toMatchObject({ code: "UPLOAD_INCOMPLETE" });

    deps.storage.put({ url: text(body, "image", "url"), mimeType: "image/png", sizeBytes: 2_048 });
    const confirmed = await call(app, { method: "POST", path: `/api/images/${id}/confirm`, bearer: SESSIONS.ana });
    expect(await confirmed.json()).toMatchObject({ image: { id, status: "ready" } });
    expect(await listed()).toMatchObject({ total: 1, items: [{ id, usageCount: 0 }] });
  });

  test("a file that is not an allowed image is refused before storage is asked", async () => {
    const { app, deps } = setup();
    const svg = await call(app, {
      method: "POST",
      path: "/api/images",
      bearer: SESSIONS.ana,
      body: { ...LOGO, mimeType: "image/svg+xml" },
    });
    expect(svg.status).toBe(422);
    expect(await svg.json()).toMatchObject({ code: "INVALID_IMAGE", details: { reason: "type" } });

    const huge = await call(app, {
      method: "POST",
      path: "/api/images",
      bearer: SESSIONS.ana,
      body: { ...LOGO, sizeBytes: MAX_IMAGE_BYTES + 1 },
    });
    expect(await huge.json()).toMatchObject({ code: "INVALID_IMAGE", details: { reason: "size" } });
    expect(deps.storage.tickets).toHaveLength(0);
  });

  test("a body without a filename is 400 VALIDATION", async () => {
    const { app } = setup();
    const response = await call(app, {
      method: "POST",
      path: "/api/images",
      bearer: SESSIONS.ana,
      body: { mimeType: "image/png", sizeBytes: 10 },
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "VALIDATION" });
  });

  test("storage failing is 502 STORAGE_FAILED and nothing is recorded", async () => {
    const { app, deps } = setup();
    deps.storage.failure = "storage is down";
    const response = await call(app, { method: "POST", path: "/api/images", bearer: SESSIONS.ana, body: LOGO });
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ code: "STORAGE_FAILED" });
    expect(deps.db.images.list().total).toBe(0);
  });

  test("the list searches and pages, with numbers for the page and its size", async () => {
    const { app, deps } = setup();
    await upload({ app, deps });
    await upload({ app, deps, request: { ...LOGO, filename: "banner.png" } });

    const found = await call(app, { path: "/api/images?search=banner", bearer: SESSIONS.ana });
    expect(await found.json()).toMatchObject({ total: 1, items: [{ filename: "banner.png" }] });

    const paged = await call(app, { path: "/api/images?pageSize=1&page=2", bearer: SESSIONS.ana });
    const body = await paged.json();
    expect(body).toMatchObject({ page: 2, pageSize: 1, total: 2 });

    expect((await call(app, { path: "/api/images?page=abc", bearer: SESSIONS.ana })).status).toBe(400);
  });

  test("one image comes with the templates that use it, and the list counts them", async () => {
    const { app, deps } = setup();
    const { id, url } = await upload({ app, deps });
    const template = deps.db.templates.create({
      input: {
        slug: "welcome",
        name: "Welcome",
        subject: "Hi",
        source: `export default () => <img src="${url}" />;`,
        variables: [],
      },
      by: ANA.email,
    });

    const one = await call(app, { path: `/api/images/${id}`, bearer: SESSIONS.ana });
    expect(await one.json()).toMatchObject({
      image: { id, url },
      templates: [{ id: template.id, slug: "welcome", name: "Welcome" }],
    });
    const list = await call(app, { path: "/api/images", bearer: SESSIONS.ana });
    expect(await list.json()).toMatchObject({ items: [{ id, usageCount: 1 }] });

    const missing = await call(app, { path: "/api/images/missing", bearer: SESSIONS.ana });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ code: "IMAGE_NOT_FOUND" });
  });

  test("the alt text is set, trimmed, and refused when it is not one line", async () => {
    const { app, deps } = setup();
    const { id } = await upload({ app, deps });

    const set = await call(app, {
      method: "PATCH",
      path: `/api/images/${id}`,
      bearer: SESSIONS.ana,
      body: { alt: "  The company logo " },
    });
    expect(await set.json()).toMatchObject({ image: { id, alt: "The company logo" } });

    const bad = await call(app, {
      method: "PATCH",
      path: `/api/images/${id}`,
      bearer: SESSIONS.ana,
      body: { alt: "two\nlines" },
    });
    expect(bad.status).toBe(422);
    expect(await bad.json()).toMatchObject({ code: "INVALID_IMAGE", details: { reason: "alt" } });

    const missing = await call(app, {
      method: "PATCH",
      path: "/api/images/missing",
      bearer: SESSIONS.ana,
      body: { alt: "x" },
    });
    expect(missing.status).toBe(404);
  });

  test("deleting removes the image and its file, and says whether the file went", async () => {
    const { app, deps } = setup();
    const { id, url } = await upload({ app, deps });

    const removed = await call(app, { method: "DELETE", path: `/api/images/${id}`, bearer: SESSIONS.ana });
    expect(await removed.json()).toEqual({ ok: true, fileDeleted: true });
    expect(await deps.storage.stat(url)).toBeNull();
    expect((await call(app, { path: `/api/images/${id}`, bearer: SESSIONS.ana })).status).toBe(404);
    expect((await call(app, { method: "DELETE", path: `/api/images/${id}`, bearer: SESSIONS.ana })).status).toBe(404);
  });

  test("when storage will not delete the file for this caller, the image still leaves the gallery", async () => {
    const { app, deps } = setup();
    const { id, url } = await upload({ app, deps });
    deps.storage.refuses.add(SESSIONS.ana);

    const removed = await call(app, { method: "DELETE", path: `/api/images/${id}`, bearer: SESSIONS.ana });
    expect(await removed.json()).toEqual({ ok: true, fileDeleted: false });
    expect(await deps.storage.stat(url)).not.toBeNull();
    expect(deps.db.images.get(id)).toBeNull();
  });
});
