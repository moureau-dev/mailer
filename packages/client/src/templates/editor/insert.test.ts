import { describe, expect, test } from "bun:test";
import { applyChange, importChange } from "./insert.ts";

/** The source after making sure it imports Img. */
function withImg(source: string): string {
  return applyChange({ source, change: importChange({ source, component: "Img" }) });
}

describe("importChange", () => {
  test("a template that already imports the component needs no change", () => {
    const source = 'import { Html, Img, Text } from "react-email";\n';
    expect(importChange({ source, component: "Img" })).toBeNull();
    expect(withImg(source)).toBe(source);
  });

  test("the name joins a one-line import", () => {
    expect(withImg('import { Html, Text } from "react-email";\nexport default 1;')).toBe(
      'import { Html, Text, Img } from "react-email";\nexport default 1;',
    );
  });

  test("a one-line import that ends in a comma keeps one comma", () => {
    expect(withImg('import { Html, Text, } from "react-email";')).toBe('import { Html, Text, Img } from "react-email";');
  });

  test("single quotes and no spaces inside the braces are left as they are", () => {
    expect(withImg("import {Html} from 'react-email';")).toBe("import {Html, Img} from 'react-email';");
  });

  test("the name joins a one-name-per-line import with the same indentation and comma style", () => {
    expect(withImg('import {\n  Html,\n  Text,\n} from "react-email";\n')).toBe(
      'import {\n  Html,\n  Text,\n  Img,\n} from "react-email";\n',
    );
    expect(withImg('import {\n\tHtml,\n\tText\n} from "react-email";\n')).toBe(
      'import {\n\tHtml,\n\tText,\n\tImg\n} from "react-email";\n',
    );
  });

  test("an empty import list gets the name", () => {
    expect(withImg('import {} from "react-email";')).toBe('import { Img } from "react-email";');
  });

  test("a template with no react-email import gets one at the top", () => {
    const source = 'import * as React from "react";\nexport default () => <p>Hi</p>;';
    expect(withImg(source)).toBe(`import { Img } from "react-email";\n${source}`);
    expect(withImg("")).toBe('import { Img } from "react-email";\n');
  });

  test("an import from another package that names the component does not count", () => {
    const source = 'import { Img } from "somewhere-else";\nimport { Html } from "react-email";';
    expect(withImg(source)).toBe('import { Img } from "somewhere-else";\nimport { Html, Img } from "react-email";');
  });

  test("the component under another name does not count, since the tag uses its own name", () => {
    expect(withImg('import { Img as Picture } from "react-email";')).toBe(
      'import { Img as Picture, Img } from "react-email";',
    );
  });

  test("something renamed to the component's name counts, since the name is taken", () => {
    const source = 'import { Image as Img } from "react-email";';
    expect(importChange({ source, component: "Img" })).toBeNull();
  });

  test("a longer name that contains the component's is not mistaken for it", () => {
    expect(withImg('import { ImgGroup } from "react-email";')).toBe('import { ImgGroup, Img } from "react-email";');
  });

  test("only the first react-email import is extended", () => {
    const source = 'import { Html } from "react-email";\nimport { Text } from "react-email";';
    expect(withImg(source)).toBe('import { Html, Img } from "react-email";\nimport { Text } from "react-email";');
  });
});

describe("applyChange", () => {
  test("inserts at the position, and leaves the source alone for no change", () => {
    expect(applyChange({ source: "abcd", change: { at: 2, insert: "--" } })).toBe("ab--cd");
    expect(applyChange({ source: "abcd", change: null })).toBe("abcd");
  });
});
