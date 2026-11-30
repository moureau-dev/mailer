import { describe, expect, test } from "bun:test";
import type { GalleryImage } from "../api.ts";
import { CONFIRM_TRIES, CONFIRM_WAIT_MS, uploadImage, type UploadSteps } from "./upload.ts";

interface PrepareCall {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
}

interface PutCall {
  uploadUrl: string;
  file: Blob;
}

interface Calls {
  prepare: PrepareCall[];
  put: PutCall[];
  confirm: string[];
  wait: number[];
}

function newCalls(): Calls {
  return { prepare: [], put: [], confirm: [], wait: [] };
}

function image(overrides: Partial<GalleryImage> = {}): GalleryImage {
  return {
    id: "img-1",
    url: "https://cdn.test/logo.png",
    assetId: "asset-1",
    filename: "logo.png",
    mimeType: "image/png",
    sizeBytes: 5,
    width: 600,
    height: 200,
    alt: "",
    status: "pending",
    uploadedBy: "ana@example.com",
    uploaderId: "user-1",
    createdAt: 1_700_000_000,
    ...overrides,
  };
}

function png(): File {
  return new File(["bytes"], "logo.png", { type: "image/png" });
}

const CONFIRMED = image({ status: "ready" });

function steps({
  calls,
  prepared = image(),
  taken = true,
  answers = [],
}: {
  calls: Calls;
  prepared?: GalleryImage;
  taken?: boolean;
  /** What confirm answers, one per call; after these it answers the confirmed image. */
  answers?: readonly (GalleryImage | null)[];
}): UploadSteps {
  let confirmIndex = 0;
  return {
    prepare: async (request) => {
      calls.prepare.push(request);
      return { image: prepared, uploadUrl: "https://storage.test/put" };
    },
    put: async (request) => {
      calls.put.push(request);
      return taken;
    },
    confirm: async (id) => {
      calls.confirm.push(id);
      const answer = answers[confirmIndex];
      confirmIndex += 1;
      return answer === undefined ? CONFIRMED : answer;
    },
    wait: async (milliseconds) => {
      calls.wait.push(milliseconds);
    },
  };
}

describe("uploadImage", () => {
  test("a good upload prepares, puts and confirms, then resolves to the confirmed image", async () => {
    const calls = newCalls();
    const prepared = image();
    const file = png();

    const result = await uploadImage({
      file,
      size: { width: 600, height: 200 },
      steps: steps({ calls, prepared }),
    });

    expect(result).toBe(CONFIRMED);
    expect(calls.prepare).toEqual([
      {
        filename: "logo.png",
        mimeType: "image/png",
        sizeBytes: file.size,
        width: 600,
        height: 200,
      },
    ]);
    expect(calls.put).toHaveLength(1);
    const put = calls.put[0];
    expect(put?.uploadUrl).toBe("https://storage.test/put");
    expect(put?.file).toBe(file);
    expect(calls.confirm).toEqual([prepared.id]);
    expect(calls.wait).toEqual([]);
  });

  test("a null pixel size sends null width and height", async () => {
    const calls = newCalls();

    await uploadImage({
      file: png(),
      size: null,
      steps: steps({ calls }),
    });

    expect(calls.prepare).toEqual([
      {
        filename: "logo.png",
        mimeType: "image/png",
        sizeBytes: 5,
        width: null,
        height: null,
      },
    ]);
  });

  test("a file the problem check refuses rejects and calls no step", async () => {
    const calls = newCalls();
    const file = new File(["bytes"], "drawing.svg", { type: "image/svg+xml" });

    const attempt = uploadImage({ file, size: null, steps: steps({ calls }) });

    await expect(attempt).rejects.toThrow("drawing.svg is not a PNG, JPEG, GIF or WebP image");
    expect(calls.prepare).toEqual([]);
    expect(calls.put).toEqual([]);
    expect(calls.confirm).toEqual([]);
    expect(calls.wait).toEqual([]);
  });

  test("a put that fails rejects with the file's name and never confirms", async () => {
    const calls = newCalls();

    const attempt = uploadImage({
      file: png(),
      size: null,
      steps: steps({ calls, taken: false }),
    });

    await expect(attempt).rejects.toThrow("logo.png could not be uploaded");
    expect(calls.confirm).toEqual([]);
  });

  test("a confirm that answers null twice and then the image resolves to it after two waits", async () => {
    const calls = newCalls();

    const result = await uploadImage({
      file: png(),
      size: null,
      steps: steps({ calls, answers: [null, null, CONFIRMED] }),
    });

    expect(result).toBe(CONFIRMED);
    expect(calls.confirm).toHaveLength(3);
    expect(calls.wait).toEqual([CONFIRM_WAIT_MS, CONFIRM_WAIT_MS]);
  });

  test("a confirm that always answers null rejects after every try but the last does not wait", async () => {
    const calls = newCalls();

    const attempt = uploadImage({
      file: png(),
      size: null,
      steps: steps({ calls, answers: [null, null, null, null, null] }),
    });

    await expect(attempt).rejects.toThrow(
      "logo.png was uploaded but storage has not confirmed it. Try again in a moment",
    );
    expect(calls.confirm).toHaveLength(CONFIRM_TRIES);
    expect(calls.wait).toHaveLength(CONFIRM_TRIES - 1);
    expect(calls.wait).toEqual(Array.from({ length: CONFIRM_TRIES - 1 }, () => CONFIRM_WAIT_MS));
  });

  test("an error from prepare is passed on unchanged", async () => {
    const calls = newCalls();
    const failure = new Error("storage is down");
    const base = steps({ calls });

    const attempt = uploadImage({
      file: png(),
      size: null,
      steps: {
        ...base,
        prepare: async () => {
          throw failure;
        },
      },
    });

    await expect(attempt).rejects.toBe(failure);
  });

  test("an error from confirm is passed on unchanged", async () => {
    const calls = newCalls();
    const failure = new Error("storage is down");
    const base = steps({ calls });

    const attempt = uploadImage({
      file: png(),
      size: null,
      steps: {
        ...base,
        confirm: async () => {
          throw failure;
        },
      },
    });

    await expect(attempt).rejects.toBe(failure);
  });
});
