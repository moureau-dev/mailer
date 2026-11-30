import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { RepositoryDeps } from "../repository.ts";
import { openTemporaryDatabase } from "../../testing.ts";
import {
  DEFAULT_IMAGE_PAGE_SIZE,
  ImagesRepository,
  MAX_IMAGE_PAGE_SIZE,
  type NewImage,
} from "./images.ts";

type TemporaryDatabase = RepositoryDeps & { close: () => void };

let nextUrl = 0;

const baseImage: NewImage = {
  url: "https://cdn.example.com/images/photo.png",
  assetId: "asset-1",
  filename: "photo.png",
  mimeType: "image/png",
  sizeBytes: 1024,
  width: 800,
  height: 600,
  uploadedBy: "ada@example.com",
  uploaderId: "user-1",
};

const image = (overrides: Partial<NewImage> = {}): NewImage => {
  nextUrl += 1;
  return { ...baseImage, url: `https://cdn.example.com/images/${nextUrl}.png`, ...overrides };
};

describe("ImagesRepository", () => {
  let handles: TemporaryDatabase;
  let repo: ImagesRepository;

  beforeEach(() => {
    handles = openTemporaryDatabase();
    repo = new ImagesRepository(handles);
  });

  afterEach(() => {
    handles.close();
  });

  function addReady(at: number, overrides: Partial<NewImage> = {}, alt = ""): string {
    const row = repo.create({ image: image(overrides), at });
    repo.markReady({ id: row.id, mimeType: row.mimeType, sizeBytes: row.sizeBytes });
    if (alt.length > 0) repo.updateAlt({ id: row.id, alt });
    return row.id;
  }

  test("create returns the stored image", () => {
    const input = image({
      url: "https://cdn.example.com/images/hero.png",
      assetId: "asset-hero",
      filename: "hero.png",
      mimeType: "image/jpeg",
      sizeBytes: 2048,
      width: 1200,
      height: 900,
      uploadedBy: "grace@example.com",
      uploaderId: "user-2",
    });

    const row = repo.create({ image: input, at: 1_700_000_000 });

    expect(row.id.length).toBeGreaterThan(0);
    expect(row).toMatchObject(input);
    expect(row.status).toBe("pending");
    expect(row.alt).toBe("");
    expect(row.createdAt).toBe(1_700_000_000);
  });

  test("create keeps a null width and height null", () => {
    const row = repo.create({ image: image({ width: null, height: null }), at: 1 });

    expect(row.width).toBeNull();
    expect(row.height).toBeNull();
  });

  test("get finds a pending image", () => {
    const created = repo.create({ image: image({ filename: "pending.png" }), at: 1 });

    expect(repo.get(created.id)).toMatchObject({ id: created.id, filename: "pending.png", status: "pending" });
  });

  test("get of an unknown id is null", () => {
    expect(repo.get("no-such-id")).toBeNull();
  });

  test("creating two images with the same url throws", () => {
    const input = image({ url: "https://cdn.example.com/images/same.png" });
    repo.create({ image: input, at: 1 });

    expect(() => repo.create({ image: { ...input, assetId: "asset-2" }, at: 2 })).toThrow();
  });

  test("list leaves out pending images and the total does not count them", () => {
    addReady(1, { filename: "ready-one.png" });
    addReady(2, { filename: "ready-two.png" });
    repo.create({ image: image({ filename: "pending.png" }), at: 3 });

    const page = repo.list();

    expect(page.items.map((row) => row.filename)).toEqual(["ready-two.png", "ready-one.png"]);
    expect(page.total).toBe(2);
  });

  test("list is newest first", () => {
    for (const at of [100, 101, 102, 103, 104]) addReady(at);

    const page = repo.list();

    expect(page.items.map((row) => row.createdAt)).toEqual([104, 103, 102, 101, 100]);
    expect(page.page).toBe(1);
    expect(page.pageSize).toBe(DEFAULT_IMAGE_PAGE_SIZE);
    expect(page.total).toBe(5);
  });

  test("images of the same second come back with the higher id first", () => {
    const ids = [1, 2, 3].map(() => addReady(50));

    const listed = repo.list().items.map((row) => row.id);

    expect(listed).toEqual([...ids].sort().reverse());
  });

  test("paging with a page size of 2 walks five images in pages of 2, 2 and 1", () => {
    for (const at of [1, 2, 3, 4, 5]) addReady(at);
    const pages = [1, 2, 3].map((page) => repo.list({ page, pageSize: 2 }));

    expect(pages.map((page) => page.items.map((row) => row.createdAt))).toEqual([
      [5, 4],
      [3, 2],
      [1],
    ]);
    expect(pages.every((page) => page.total === 5)).toBe(true);
    expect(new Set(pages.flatMap((page) => page.items.map((row) => row.id))).size).toBe(5);
  });

  test("a page past the end is empty and still reports the total", () => {
    for (const at of [1, 2, 3, 4, 5]) addReady(at);

    const page = repo.list({ page: 4, pageSize: 2 });

    expect(page.items).toEqual([]);
    expect(page.total).toBe(5);
  });

  test("a page size of 0 uses the default", () => {
    addReady(1);

    expect(repo.list({ pageSize: 0 }).pageSize).toBe(DEFAULT_IMAGE_PAGE_SIZE);
  });

  test("a page size of 1000 is capped at the maximum", () => {
    expect(repo.list({ pageSize: 1000 }).pageSize).toBe(MAX_IMAGE_PAGE_SIZE);
  });

  test("page 0 is page 1", () => {
    for (const at of [1, 2, 3]) addReady(at);

    const first = repo.list({ page: 1, pageSize: 2 });
    const zero = repo.list({ page: 0, pageSize: 2 });

    expect(zero.page).toBe(1);
    expect(zero.items.map((row) => row.id)).toEqual(first.items.map((row) => row.id));
  });

  test("search matches the filename", () => {
    addReady(1, { filename: "summer-logo.png" });
    addReady(2, { filename: "winter.png" });

    const page = repo.list({ search: "logo" });

    expect(page.items.map((row) => row.filename)).toEqual(["summer-logo.png"]);
  });

  test("search matches the alt text", () => {
    addReady(1, { filename: "one.png" }, "A red bicycle");
    addReady(2, { filename: "two.png" }, "A blue train");

    const page = repo.list({ search: "bicycle" });

    expect(page.items.map((row) => row.filename)).toEqual(["one.png"]);
  });

  test("search ignores letter case", () => {
    addReady(1, { filename: "Logo.PNG" });

    const page = repo.list({ search: "logo" });

    expect(page.items.map((row) => row.filename)).toEqual(["Logo.PNG"]);
  });

  test("a whitespace-only search matches everything", () => {
    addReady(1, { filename: "one.png" });
    addReady(2, { filename: "two.png" });

    const page = repo.list({ search: "   " });

    expect(page.items).toHaveLength(2);
    expect(page.total).toBe(2);
  });

  test("search total counts only matches", () => {
    addReady(1, { filename: "logo.png" });
    addReady(2, { filename: "logo-dark.png" });
    addReady(3, { filename: "photo.png" });
    repo.create({ image: image({ filename: "logo-pending.png" }), at: 4 });

    const page = repo.list({ search: "logo" });

    expect(page.items.map((row) => row.filename)).toEqual(["logo-dark.png", "logo.png"]);
    expect(page.total).toBe(2);
  });

  test("search treats % literally", () => {
    addReady(1, { filename: "100%.png" });
    addReady(2, { filename: "100x.png" });

    const page = repo.list({ search: "100%" });

    expect(page.items.map((row) => row.filename)).toEqual(["100%.png"]);
  });

  test("search treats _ literally", () => {
    addReady(1, { filename: "a_b.png" });
    addReady(2, { filename: "axb.png" });

    const page = repo.list({ search: "a_b" });

    expect(page.items.map((row) => row.filename)).toEqual(["a_b.png"]);
  });

  test("markReady flips the status and replaces the type and size and the image appears in list", () => {
    const created = repo.create({
      image: image({ mimeType: "image/png", sizeBytes: 1024 }),
      at: 1,
    });

    const ready = repo.markReady({ id: created.id, mimeType: "image/jpeg", sizeBytes: 4096 });

    expect(ready).toMatchObject({ id: created.id, status: "ready", mimeType: "image/jpeg", sizeBytes: 4096 });
    expect(repo.list().items.map((row) => row.id)).toEqual([created.id]);
  });

  test("markReady of an unknown id is null", () => {
    expect(repo.markReady({ id: "no-such-id", mimeType: "image/png", sizeBytes: 1 })).toBeNull();
  });

  test("updateAlt sets the text", () => {
    const created = repo.create({ image: image(), at: 1 });

    const updated = repo.updateAlt({ id: created.id, alt: "The team on launch day" });

    expect(updated?.alt).toBe("The team on launch day");
    expect(repo.get(created.id)?.alt).toBe("The team on launch day");
  });

  test("updateAlt of an unknown id is null", () => {
    expect(repo.updateAlt({ id: "no-such-id", alt: "text" })).toBeNull();
  });

  test("delete removes the row and returns true", () => {
    const created = repo.create({ image: image(), at: 1 });

    expect(repo.delete(created.id)).toBe(true);
    expect(repo.get(created.id)).toBeNull();
  });

  test("delete of an unknown id is false", () => {
    expect(repo.delete("no-such-id")).toBe(false);
  });

  test("prunePending removes only pending rows created before the time and returns the count", () => {
    const oldPending = repo.create({ image: image(), at: 100 }).id;
    const boundaryPending = repo.create({ image: image(), at: 200 }).id;
    const oldReady = addReady(100);

    const removed = repo.prunePending(200);

    expect(removed).toBe(1);
    expect(repo.get(oldPending)).toBeNull();
    expect(repo.get(boundaryPending)?.status).toBe("pending");
    expect(repo.get(oldReady)?.status).toBe("ready");
  });
});
