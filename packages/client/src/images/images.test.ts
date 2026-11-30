import { describe, expect, test } from "bun:test";
import {
  ACCEPT_ATTRIBUTE,
  MAX_BYTES,
  dimensionsLabel,
  fileProblem,
  formatBytes,
  imageTag,
  pageCount,
  rangeLabel,
  usageLabel,
} from "./images.ts";

function file(overrides: Partial<{ name: string; type: string; size: number }> = {}) {
  return { name: "logo.png", type: "image/png", size: 1000, ...overrides };
}

describe("fileProblem", () => {
  test("every accepted type passes", () => {
    for (const type of ["image/png", "image/jpeg", "image/gif", "image/webp"]) {
      expect(fileProblem(file({ type }))).toBeNull();
    }
  });

  test("a type in uppercase passes", () => {
    expect(fileProblem(file({ type: "IMAGE/PNG" }))).toBeNull();
  });

  test("an SVG is refused with the file's name", () => {
    expect(fileProblem(file({ name: "drawing.svg", type: "image/svg+xml" }))).toBe(
      "drawing.svg is not a PNG, JPEG, GIF or WebP image",
    );
  });

  test("a PDF is refused with the file's name", () => {
    expect(fileProblem(file({ name: "menu.pdf", type: "application/pdf" }))).toBe(
      "menu.pdf is not a PNG, JPEG, GIF or WebP image",
    );
  });

  test("a file of MAX_BYTES passes", () => {
    expect(fileProblem(file({ size: MAX_BYTES }))).toBeNull();
  });

  test("one byte over MAX_BYTES is refused with its size and the limit", () => {
    expect(fileProblem(file({ size: MAX_BYTES + 1 }))).toBe(
      "logo.png is 5.0 MB. The limit is 5 MB",
    );
  });

  test("an empty file is refused", () => {
    expect(fileProblem(file({ size: 0 }))).toBe("logo.png is empty");
  });

  test("a file that is the wrong type and too large reports the type", () => {
    expect(fileProblem(file({ type: "image/svg+xml", size: MAX_BYTES + 1 }))).toBe(
      "logo.png is not a PNG, JPEG, GIF or WebP image",
    );
  });
});

describe("formatBytes", () => {
  test("zero", () => {
    expect(formatBytes(0)).toBe("0 B");
  });

  test("bytes below a kilobyte", () => {
    expect(formatBytes(812)).toBe("812 B");
    expect(formatBytes(1023)).toBe("1023 B");
  });

  test("one kilobyte", () => {
    expect(formatBytes(1024)).toBe("1.0 KB");
  });

  test("one and a half kilobytes", () => {
    expect(formatBytes(1536)).toBe("1.5 KB");
  });

  test("one megabyte", () => {
    expect(formatBytes(1048576)).toBe("1.0 MB");
  });

  test("five megabytes", () => {
    expect(formatBytes(5242880)).toBe("5.0 MB");
  });

  test("a negative number is zero bytes", () => {
    expect(formatBytes(-1)).toBe("0 B");
  });

  test("not a number is zero bytes", () => {
    expect(formatBytes(Number.NaN)).toBe("0 B");
  });
});

describe("dimensionsLabel", () => {
  test("both sides known", () => {
    expect(dimensionsLabel({ width: 600, height: 200 })).toBe("600 × 200");
  });

  test("the width unknown", () => {
    expect(dimensionsLabel({ width: null, height: 200 })).toBeNull();
  });

  test("the height unknown", () => {
    expect(dimensionsLabel({ width: 600, height: null })).toBeNull();
  });
});

describe("usageLabel", () => {
  test("not used", () => {
    expect(usageLabel(0)).toBe("Not used");
  });

  test("one template", () => {
    expect(usageLabel(1)).toBe("Used in 1 template");
  });

  test("three templates", () => {
    expect(usageLabel(3)).toBe("Used in 3 templates");
  });
});

describe("imageTag", () => {
  test("with a size", () => {
    expect(
      imageTag({ url: "https://cdn.test/logo.png", alt: "Logo", width: 600, height: 200 }),
    ).toBe('<Img src="https://cdn.test/logo.png" alt="Logo" width="600" height="200" />');
  });

  test("without a size", () => {
    expect(
      imageTag({ url: "https://cdn.test/logo.png", alt: "Logo", width: null, height: null }),
    ).toBe('<Img src="https://cdn.test/logo.png" alt="Logo" />');
  });

  test("an empty alt is still there", () => {
    expect(
      imageTag({ url: "https://cdn.test/logo.png", alt: "", width: 600, height: 200 }),
    ).toBe('<Img src="https://cdn.test/logo.png" alt="" width="600" height="200" />');
  });

  test("quotes, ampersands, angle brackets and braces are escaped", () => {
    const tag = imageTag({
      url: "https://cdn.test/a.png?x=1&y=2",
      alt: 'He said "hi" & <left> {x}',
      width: 10,
      height: 20,
    });

    expect(tag).toBe(
      '<Img src="https://cdn.test/a.png?x=1&amp;y=2" alt="He said &quot;hi&quot; &amp; &lt;left&gt; &#123;x&#125;" width="10" height="20" />',
    );
    expect(tag).not.toContain("{");
    expect(tag).not.toContain('"hi"');
    expect(tag.slice("<Img ".length, -" />".length)).not.toContain("<");
  });
});

describe("pageCount", () => {
  test("no items is one page", () => {
    expect(pageCount({ total: 0, pageSize: 24 })).toBe(1);
  });

  test("a full page is one page", () => {
    expect(pageCount({ total: 24, pageSize: 24 })).toBe(1);
  });

  test("one more than a full page is two pages", () => {
    expect(pageCount({ total: 25, pageSize: 24 })).toBe(2);
  });
});

describe("rangeLabel", () => {
  test("the first page", () => {
    expect(rangeLabel({ page: 1, pageSize: 24, total: 57 })).toBe("1-24 of 57");
  });

  test("a last page that is not full", () => {
    expect(rangeLabel({ page: 3, pageSize: 24, total: 57 })).toBe("49-57 of 57");
  });

  test("nothing", () => {
    expect(rangeLabel({ page: 1, pageSize: 24, total: 0 })).toBe("No images");
  });
});

describe("ACCEPT_ATTRIBUTE", () => {
  test("is the four types joined by commas", () => {
    expect(ACCEPT_ATTRIBUTE).toBe("image/png,image/jpeg,image/gif,image/webp");
  });
});
