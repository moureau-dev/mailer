import { describe, expect, test } from "bun:test";
import { temporaryDb } from "../../platform/db/testing.ts";
import { MemoryStorage } from "../../platform/storage";
import { isMailerError, MAX_IMAGE_BYTES, type ErrorCode } from "../../types";
import {
  confirmUpload,
  deleteImage,
  getImage,
  listImages,
  PENDING_UPLOAD_SECONDS,
  prepareUpload,
  prunePendingUploads,
  updateImage,
} from "./images.ts";

const ANA = { id: "user-ana", email: "ana@example.com" };
const SESSION = "session-ana";
const LOGO = { filename: "Company Logo.PNG", mimeType: "image/png", sizeBytes: 2_048, width: 600, height: 200 };

function setup() {
  const deps = { db: temporaryDb(), storage: new MemoryStorage() };
  return deps;
}

/** A whole upload: prepare, the browser's PUT, confirm. */
async function upload(deps: ReturnType<typeof setup>, request = LOGO) {
  const { image } = await prepareUpload({ deps, request, sessionId: SESSION, user: ANA });
  deps.storage.put({ url: image.url, mimeType: request.mimeType, sizeBytes: request.sizeBytes });
  return confirmUpload({ deps, id: image.id, sessionId: SESSION });
}

async function refusal(promise: Promise<unknown>): Promise<{ code: ErrorCode; details: Record<string, unknown> }> {
  try {
    await promise;
  } catch (error) {
    if (isMailerError(error)) return { code: error.code, details: error.details };
    throw error;
  }
  throw new Error("expected a refusal");
}

function templateUsing(deps: ReturnType<typeof setup>, { slug, url }: { slug: string; url: string }) {
  return deps.db.templates.create({
    input: {
      slug,
      name: slug,
      subject: "Hi",
      source: `export default () => <img src="${url}" />;`,
      variables: [],
    },
    by: ANA.email,
  });
}

describe("preparing an upload", () => {
  test("asks storage as the caller, with a safe filename, and records the image as pending", async () => {
    const deps = setup();
    const { image, uploadUrl } = await prepareUpload({ deps, request: LOGO, sessionId: SESSION, user: ANA });

    expect(deps.storage.tickets).toHaveLength(1);
    expect(deps.storage.tickets[0]).toMatchObject({
      sessionId: SESSION,
      filename: "company-logo.png",
      mimeType: "image/png",
      sizeBytes: 2_048,
    });
    expect(uploadUrl).toBe(deps.storage.tickets[0]?.uploadUrl ?? "");
    expect(image).toMatchObject({
      url: deps.storage.tickets[0]?.publicUrl,
      assetId: deps.storage.tickets[0]?.assetId,
      filename: "company-logo.png",
      status: "pending",
      width: 600,
      height: 200,
      uploadedBy: ANA.email,
      uploaderId: ANA.id,
    });
  });

  test("a pending image is not in the gallery yet", async () => {
    const deps = setup();
    await prepareUpload({ deps, request: LOGO, sessionId: SESSION, user: ANA });
    expect(listImages({ db: deps.db }).total).toBe(0);
  });

  test("a file that is not an allowed image never reaches storage", async () => {
    const deps = setup();
    const svg = await refusal(
      prepareUpload({ deps, request: { ...LOGO, mimeType: "image/svg+xml" }, sessionId: SESSION, user: ANA }),
    );
    expect(svg).toMatchObject({ code: "INVALID_IMAGE", details: { reason: "type" } });
    const huge = await refusal(
      prepareUpload({ deps, request: { ...LOGO, sizeBytes: MAX_IMAGE_BYTES + 1 }, sessionId: SESSION, user: ANA }),
    );
    expect(huge).toMatchObject({ code: "INVALID_IMAGE", details: { reason: "size" } });
    expect(deps.storage.tickets).toHaveLength(0);
    expect(deps.db.images.list().total).toBe(0);
  });

  test("when storage fails, nothing is recorded", async () => {
    const deps = setup();
    deps.storage.failure = "storage is down";
    expect((await refusal(prepareUpload({ deps, request: LOGO, sessionId: SESSION, user: ANA }))).code).toBe(
      "STORAGE_FAILED",
    );
    expect(deps.db.images.list().total).toBe(0);
  });
});

describe("confirming an upload", () => {
  test("makes the image ready with what storage says the file is", async () => {
    const deps = setup();
    const { image } = await prepareUpload({ deps, request: LOGO, sessionId: SESSION, user: ANA });
    // The browser said 2 048 bytes of PNG; the file that arrived is a 3 000 byte JPEG.
    deps.storage.put({ url: image.url, mimeType: "image/jpeg", sizeBytes: 3_000 });

    const ready = await confirmUpload({ deps, id: image.id, sessionId: SESSION });
    expect(ready).toMatchObject({ id: image.id, status: "ready", mimeType: "image/jpeg", sizeBytes: 3_000 });
    expect(listImages({ db: deps.db }).items.map((item) => item.id)).toEqual([image.id]);
  });

  test("a file that has not arrived is UPLOAD_INCOMPLETE and can be confirmed later", async () => {
    const deps = setup();
    const { image } = await prepareUpload({ deps, request: LOGO, sessionId: SESSION, user: ANA });

    expect((await refusal(confirmUpload({ deps, id: image.id, sessionId: SESSION }))).code).toBe("UPLOAD_INCOMPLETE");
    expect(deps.db.images.get(image.id)?.status).toBe("pending");

    deps.storage.put({ url: image.url, mimeType: "image/png", sizeBytes: 2_048 });
    expect((await confirmUpload({ deps, id: image.id, sessionId: SESSION })).status).toBe("ready");
  });

  test("a file that turns out not to be an image is removed from the gallery and from storage", async () => {
    const deps = setup();
    const { image } = await prepareUpload({ deps, request: LOGO, sessionId: SESSION, user: ANA });
    deps.storage.put({ url: image.url, mimeType: "text/html", sizeBytes: 500 });

    expect(await refusal(confirmUpload({ deps, id: image.id, sessionId: SESSION }))).toMatchObject({
      code: "INVALID_IMAGE",
      details: { reason: "type" },
    });
    expect(deps.db.images.get(image.id)).toBeNull();
    expect(deps.storage.removed).toEqual([image.assetId]);
  });

  test("a file larger than the limit is removed too, whatever the browser declared", async () => {
    const deps = setup();
    const { image } = await prepareUpload({ deps, request: LOGO, sessionId: SESSION, user: ANA });
    deps.storage.put({ url: image.url, mimeType: "image/png", sizeBytes: MAX_IMAGE_BYTES + 1 });

    expect((await refusal(confirmUpload({ deps, id: image.id, sessionId: SESSION }))).details.reason).toBe("size");
    expect(deps.db.images.get(image.id)).toBeNull();
  });

  test("headers storage does not send fall back to what was declared", async () => {
    const deps = setup();
    const { image } = await prepareUpload({ deps, request: LOGO, sessionId: SESSION, user: ANA });
    deps.storage.put({ url: image.url, mimeType: null, sizeBytes: null });

    expect(await confirmUpload({ deps, id: image.id, sessionId: SESSION })).toMatchObject({
      status: "ready",
      mimeType: "image/png",
      sizeBytes: 2_048,
    });
  });

  test("confirming twice is harmless, and an unknown id is IMAGE_NOT_FOUND", async () => {
    const deps = setup();
    const ready = await upload(deps);
    expect(await confirmUpload({ deps, id: ready.id, sessionId: SESSION })).toEqual(ready);
    expect((await refusal(confirmUpload({ deps, id: "missing", sessionId: SESSION }))).code).toBe("IMAGE_NOT_FOUND");
  });
});

describe("the gallery", () => {
  test("lists ready images with how many templates use each", async () => {
    const deps = setup();
    const logo = await upload(deps);
    const banner = await upload(deps, { ...LOGO, filename: "banner.png" });
    templateUsing(deps, { slug: "welcome", url: logo.url });
    templateUsing(deps, { slug: "receipt", url: logo.url });

    const page = listImages({ db: deps.db });
    expect(page.total).toBe(2);
    const counts = Object.fromEntries(page.items.map((item) => [item.id, item.usageCount]));
    expect(counts).toEqual({ [logo.id]: 2, [banner.id]: 0 });
  });

  test("passes the search and the paging on", async () => {
    const deps = setup();
    await upload(deps);
    await upload(deps, { ...LOGO, filename: "banner.png" });
    expect(listImages({ db: deps.db, filter: { search: "banner" } }).items.map((item) => item.filename)).toEqual([
      "banner.png",
    ]);
    expect(listImages({ db: deps.db, filter: { pageSize: 1 } })).toMatchObject({ pageSize: 1, total: 2 });
  });

  test("one image comes with the templates that use it", async () => {
    const deps = setup();
    const logo = await upload(deps);
    const welcome = templateUsing(deps, { slug: "welcome", url: logo.url });
    templateUsing(deps, { slug: "plain", url: "https://elsewhere.example/x.png" });

    expect(getImage({ db: deps.db, id: logo.id })).toEqual({
      image: logo,
      templates: [{ id: welcome.id, slug: "welcome", name: "welcome" }],
    });
    expect(() => getImage({ db: deps.db, id: "missing" })).toThrow("Image not found");
  });

  test("the alt text is trimmed and checked", async () => {
    const deps = setup();
    const logo = await upload(deps);
    expect(updateImage({ db: deps.db, id: logo.id, alt: "  The company logo  " }).alt).toBe("The company logo");
    expect(() => updateImage({ db: deps.db, id: logo.id, alt: "two\nlines" })).toThrow();
    expect(deps.db.images.get(logo.id)?.alt).toBe("The company logo");
    expect(() => updateImage({ db: deps.db, id: "missing", alt: "x" })).toThrow("Image not found");
  });
});

describe("deleting an image", () => {
  test("removes it from the gallery and deletes the file as the caller", async () => {
    const deps = setup();
    const logo = await upload(deps);

    expect(await deleteImage({ deps, id: logo.id, sessionId: SESSION })).toEqual({ fileDeleted: true });
    expect(deps.db.images.get(logo.id)).toBeNull();
    expect(deps.storage.removed).toEqual([logo.assetId]);
    expect(await deps.storage.stat(logo.url)).toBeNull();
  });

  test("when storage refuses the caller, the image still leaves the gallery and the answer says the file stayed", async () => {
    const deps = setup();
    const logo = await upload(deps);
    deps.storage.refuses.add("session-bob");

    expect(await deleteImage({ deps, id: logo.id, sessionId: "session-bob" })).toEqual({ fileDeleted: false });
    expect(deps.db.images.get(logo.id)).toBeNull();
    expect(await deps.storage.stat(logo.url)).not.toBeNull();
  });

  test("an unknown id is IMAGE_NOT_FOUND and storage is not asked", async () => {
    const deps = setup();
    expect((await refusal(deleteImage({ deps, id: "missing", sessionId: SESSION }))).code).toBe("IMAGE_NOT_FOUND");
    expect(deps.storage.removed).toEqual([]);
  });
});

describe("cleaning up uploads that were never confirmed", () => {
  test("removes pending rows older than the grace period and nothing else", async () => {
    const deps = setup();
    const now = 1_800_000_000;
    const row = (name: string, at: number) =>
      deps.db.images.create({
        image: {
          url: `https://cdn.test/${name}`,
          assetId: name,
          filename: name,
          mimeType: "image/png",
          sizeBytes: 10,
          width: null,
          height: null,
          uploadedBy: ANA.email,
          uploaderId: ANA.id,
        },
        at,
      });
    const stale = row("stale.png", now - PENDING_UPLOAD_SECONDS - 1);
    const fresh = row("fresh.png", now - PENDING_UPLOAD_SECONDS);
    const old = row("old-but-ready.png", now - 10 * PENDING_UPLOAD_SECONDS);
    deps.db.images.markReady({ id: old.id, mimeType: "image/png", sizeBytes: 10 });

    expect(prunePendingUploads({ db: deps.db, now })).toBe(1);
    expect(deps.db.images.get(stale.id)).toBeNull();
    expect(deps.db.images.get(fresh.id)).not.toBeNull();
    expect(deps.db.images.get(old.id)).not.toBeNull();
  });
});
