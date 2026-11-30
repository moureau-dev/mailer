import { describe, expect, test } from "bun:test";
import { MAX_IMAGE_BYTES, MailerError, type ImageMimeType } from "../../types";
import {
  MAX_ALT_LENGTH,
  MAX_DIMENSION,
  MAX_FILENAME_LENGTH,
  checkAlt,
  checkStored,
  checkUpload,
  extensionFor,
  isImageMimeType,
  safeFilename,
  usedIn,
} from "./images.ts";

const SAFE_FILENAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(png|jpg|gif|webp)$/;

function refusal(run: () => unknown): MailerError {
  try {
    run();
  } catch (error) {
    if (error instanceof MailerError) return error;
    throw error;
  }
  throw new Error("expected the call to be refused");
}

describe("isImageMimeType", () => {
  test("image/png is an image type", () => {
    expect(isImageMimeType("image/png")).toBe(true);
  });

  test("image/jpeg is an image type", () => {
    expect(isImageMimeType("image/jpeg")).toBe(true);
  });

  test("image/gif is an image type", () => {
    expect(isImageMimeType("image/gif")).toBe(true);
  });

  test("image/webp is an image type", () => {
    expect(isImageMimeType("image/webp")).toBe(true);
  });

  test("image/svg+xml is not an image type", () => {
    expect(isImageMimeType("image/svg+xml")).toBe(false);
  });

  test("application/pdf is not an image type", () => {
    expect(isImageMimeType("application/pdf")).toBe(false);
  });

  test("an empty type is not an image type", () => {
    expect(isImageMimeType("")).toBe(false);
  });
});

describe("extensionFor", () => {
  test("png goes with image/png", () => {
    expect(extensionFor("image/png")).toBe("png");
  });

  test("jpg goes with image/jpeg", () => {
    expect(extensionFor("image/jpeg")).toBe("jpg");
  });

  test("gif goes with image/gif", () => {
    expect(extensionFor("image/gif")).toBe("gif");
  });

  test("webp goes with image/webp", () => {
    expect(extensionFor("image/webp")).toBe("webp");
  });
});

describe("safeFilename", () => {
  test("a plain name is kept", () => {
    expect(safeFilename({ filename: "photo.png", mimeType: "image/png" })).toBe("photo.png");
  });

  test("a Windows path keeps only its last part", () => {
    const filename = "C:\\Users\\ana\\Pictures\\Holiday.JPG";
    expect(safeFilename({ filename, mimeType: "image/jpeg" })).toBe("holiday.jpg");
  });

  test("a Unix path keeps only its last part", () => {
    const filename = "/tmp/uploads/Beach Party.gif";
    expect(safeFilename({ filename, mimeType: "image/gif" })).toBe("beach-party.gif");
  });

  test("an uppercase name with spaces and accents is tidied", () => {
    const filename = "Café Crème.PNG";
    expect(safeFilename({ filename, mimeType: "image/png" })).toBe("cafe-creme.png");
  });

  test("an extension that disagrees with the type gets the type's extension", () => {
    expect(safeFilename({ filename: "drawing.png", mimeType: "image/jpeg" })).toBe("drawing.jpg");
  });

  test("a name with several dots keeps the parts before the last dot", () => {
    expect(safeFilename({ filename: "my.photo.final.jpeg", mimeType: "image/jpeg" })).toBe(
      "my-photo-final.jpg",
    );
  });

  test("a name of only symbols becomes image", () => {
    expect(safeFilename({ filename: "!!!", mimeType: "image/webp" })).toBe("image.webp");
  });

  test("a name starting with a dot keeps the text after it", () => {
    expect(safeFilename({ filename: ".hidden", mimeType: "image/png" })).toBe("hidden.png");
  });

  test("a very long name is cut to the maximum with no trailing hyphen", () => {
    const stem = `${"a".repeat(MAX_FILENAME_LENGTH - 1 - 3 - 1)} ${"b".repeat(10)}`;
    const filename = safeFilename({ filename: `${stem}.png`, mimeType: "image/png" });
    expect(filename).toBe(`${"a".repeat(115)}.png`);
    expect(filename.length).toBeLessThanOrEqual(MAX_FILENAME_LENGTH);
    expect(filename.endsWith(".png")).toBe(true);
  });

  test("every result is a safe name matching the pattern", () => {
    const cases: { filename: string; mimeType: ImageMimeType }[] = [
      { filename: "photo.png", mimeType: "image/png" },
      { filename: "C:\\a\\Holiday.JPG", mimeType: "image/jpeg" },
      { filename: "/tmp/Beach Party.gif", mimeType: "image/gif" },
      { filename: "Café Crème.PNG", mimeType: "image/png" },
      { filename: "drawing.png", mimeType: "image/jpeg" },
      { filename: "my.photo.final.jpeg", mimeType: "image/jpeg" },
      { filename: "!!!", mimeType: "image/webp" },
      { filename: ".hidden", mimeType: "image/png" },
      { filename: "a".repeat(400), mimeType: "image/gif" },
    ];
    for (const { filename, mimeType } of cases) {
      const result = safeFilename({ filename, mimeType });
      expect(result).toMatch(SAFE_FILENAME);
      expect(result.length).toBeGreaterThanOrEqual(5);
    }
  });
});

describe("checkUpload", () => {
  test("a good request is returned tidied", () => {
    const checked = checkUpload({
      filename: "Picture 1.PNG",
      mimeType: "image/png",
      sizeBytes: 1234,
      width: 640,
      height: 480,
    });
    expect(checked).toEqual({
      filename: "picture-1.png",
      mimeType: "image/png",
      sizeBytes: 1234,
      width: 640,
      height: 480,
    });
  });

  test("an uppercase type is accepted and lowercased", () => {
    const checked = checkUpload({ filename: "a.png", mimeType: "IMAGE/PNG", sizeBytes: 10 });
    expect(checked.mimeType).toBe("image/png");
  });

  test("an SVG is refused for its type", () => {
    const error = refusal(() =>
      checkUpload({ filename: "logo.svg", mimeType: "image/svg+xml", sizeBytes: 10 }),
    );
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "type" });
  });

  test("a PDF is refused for its type", () => {
    const error = refusal(() =>
      checkUpload({ filename: "doc.pdf", mimeType: "application/pdf", sizeBytes: 10 }),
    );
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "type" });
  });

  test("a size of zero is refused", () => {
    const error = refusal(() => checkUpload({ filename: "a.png", mimeType: "image/png", sizeBytes: 0 }));
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "size" });
  });

  test("a size over the limit is refused and names the limit in megabytes", () => {
    const error = refusal(() =>
      checkUpload({ filename: "a.png", mimeType: "image/png", sizeBytes: MAX_IMAGE_BYTES + 1 }),
    );
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "size" });
    expect(error.message).toContain("5 MB");
  });

  test("a fractional size is refused", () => {
    const error = refusal(() =>
      checkUpload({ filename: "a.png", mimeType: "image/png", sizeBytes: 10.5 }),
    );
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "size" });
  });

  test("an empty filename is refused", () => {
    const error = refusal(() => checkUpload({ filename: "", mimeType: "image/png", sizeBytes: 10 }));
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "filename" });
  });

  test("a width without a height is refused", () => {
    const error = refusal(() =>
      checkUpload({ filename: "a.png", mimeType: "image/png", sizeBytes: 10, width: 100 }),
    );
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "dimensions" });
  });

  test("a width of zero is refused", () => {
    const error = refusal(() =>
      checkUpload({ filename: "a.png", mimeType: "image/png", sizeBytes: 10, width: 0, height: 100 }),
    );
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "dimensions" });
  });

  test("a width over the limit is refused", () => {
    const error = refusal(() =>
      checkUpload({
        filename: "a.png",
        mimeType: "image/png",
        sizeBytes: 10,
        width: MAX_DIMENSION + 1,
        height: 100,
      }),
    );
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "dimensions" });
  });

  test("a fractional height is refused", () => {
    const error = refusal(() =>
      checkUpload({
        filename: "a.png",
        mimeType: "image/png",
        sizeBytes: 10,
        width: 100,
        height: 50.5,
      }),
    );
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "dimensions" });
  });

  test("a size of exactly the limit passes", () => {
    const checked = checkUpload({ filename: "a.png", mimeType: "image/png", sizeBytes: MAX_IMAGE_BYTES });
    expect(checked.sizeBytes).toBe(MAX_IMAGE_BYTES);
  });

  test("absent dimensions give null", () => {
    const checked = checkUpload({ filename: "a.png", mimeType: "image/png", sizeBytes: 10 });
    expect(checked.width).toBeNull();
    expect(checked.height).toBeNull();
  });

  test("null dimensions give null", () => {
    const checked = checkUpload({
      filename: "a.png",
      mimeType: "image/png",
      sizeBytes: 10,
      width: null,
      height: null,
    });
    expect(checked.width).toBeNull();
    expect(checked.height).toBeNull();
  });
});

describe("checkStored", () => {
  test("a good object is returned", () => {
    expect(checkStored({ mimeType: "image/png", sizeBytes: 10 })).toEqual({
      mimeType: "image/png",
      sizeBytes: 10,
    });
  });

  test("a type with different letter case is accepted and lowercased", () => {
    expect(checkStored({ mimeType: "IMAGE/JPEG", sizeBytes: 10 })).toEqual({
      mimeType: "image/jpeg",
      sizeBytes: 10,
    });
  });

  test("a null type is refused", () => {
    const error = refusal(() => checkStored({ mimeType: null, sizeBytes: 10 }));
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "type" });
  });

  test("a type that is not an image is refused", () => {
    const error = refusal(() => checkStored({ mimeType: "application/pdf", sizeBytes: 10 }));
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "type" });
  });

  test("a null size is refused", () => {
    const error = refusal(() => checkStored({ mimeType: "image/png", sizeBytes: null }));
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "size" });
  });

  test("a size over the limit is refused", () => {
    const error = refusal(() =>
      checkStored({ mimeType: "image/png", sizeBytes: MAX_IMAGE_BYTES + 1 }),
    );
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "size" });
  });
});

describe("checkAlt", () => {
  test("the text is trimmed", () => {
    expect(checkAlt("  A cat on a mat  ")).toBe("A cat on a mat");
  });

  test("an empty text is allowed", () => {
    expect(checkAlt("")).toBe("");
  });

  test("a text of exactly the maximum length passes", () => {
    const alt = "a".repeat(MAX_ALT_LENGTH);
    expect(checkAlt(alt)).toBe(alt);
  });

  test("a text one character over the maximum is refused", () => {
    const error = refusal(() => checkAlt("a".repeat(MAX_ALT_LENGTH + 1)));
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "alt" });
  });

  test("a line feed is refused", () => {
    const error = refusal(() => checkAlt("first line\nsecond line"));
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "alt" });
  });

  test("a carriage return is refused", () => {
    const error = refusal(() => checkAlt("first line\rsecond line"));
    expect(error.code).toBe("INVALID_IMAGE");
    expect(error.details).toEqual({ reason: "alt" });
  });
});

describe("usedIn", () => {
  const url = "https://cdn.example.com/a.png";
  const templates = [
    { id: "1", slug: "welcome", name: "Welcome", source: `<img src="${url}">` },
    { id: "2", slug: "plain", name: "Plain", source: "<p>No image here</p>" },
    { id: "3", slug: "second", name: "Second", source: `<img src="${url}"> and more` },
  ];

  test("finds the templates whose source has the url, in order, with only three fields", () => {
    expect(usedIn({ url, templates })).toEqual([
      { id: "1", slug: "welcome", name: "Welcome" },
      { id: "3", slug: "second", name: "Second" },
    ]);
  });

  test("a template without the url is left out", () => {
    const found = usedIn({ url, templates }).map((template) => template.id);
    expect(found).not.toContain("2");
  });

  test("an empty url matches nothing", () => {
    expect(usedIn({ url: "", templates })).toEqual([]);
  });

  test("a url that is a prefix of a longer url in a source still counts", () => {
    const longer = [{ id: "1", slug: "welcome", name: "Welcome", source: `<img src="${url}?w=600">` }];
    expect(usedIn({ url, templates: longer })).toEqual([
      { id: "1", slug: "welcome", name: "Welcome" },
    ]);
  });
});
