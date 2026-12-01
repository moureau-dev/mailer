import { describe, expect, test } from "bun:test";
import { applyChange, headChange, importChange } from "./insert.ts";

/** The source after making sure it imports Img. */
function withImg(source: string): string {
  return applyChange({ source, change: importChange({ source, components: ["Img"] }) });
}

describe("importChange", () => {
  test("a template that already imports the component needs no change", () => {
    const source = 'import { Html, Img, Text } from "react-email";\n';
    expect(importChange({ source, components: ["Img"] })).toBeNull();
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
    expect(importChange({ source, components: ["Img"] })).toBeNull();
  });

  test("a longer name that contains the component's is not mistaken for it", () => {
    expect(withImg('import { ImgGroup } from "react-email";')).toBe('import { ImgGroup, Img } from "react-email";');
  });

  test("only the first react-email import is extended", () => {
    const source = 'import { Html } from "react-email";\nimport { Text } from "react-email";';
    expect(withImg(source)).toBe('import { Html, Img } from "react-email";\nimport { Text } from "react-email";');
  });

  test("of two components, only the one not imported yet is added", () => {
    const source = 'import { Head, Html } from "react-email";';
    expect(applyChange({ source, change: importChange({ source, components: ["Font", "Head"] }) })).toBe(
      'import { Head, Html, Font } from "react-email";',
    );
  });

  test("two components both imported need no change", () => {
    const source = 'import { Font, Head, Html } from "react-email";';
    expect(importChange({ source, components: ["Font", "Head"] })).toBeNull();
  });

  test("a template with no react-email import gets one line with both components", () => {
    const source = "export default () => null;\n";
    expect(applyChange({ source, change: importChange({ source, components: ["Font", "Head"] }) })).toBe(
      `import { Font, Head } from "react-email";\n${source}`,
    );
  });

  test("two new names join a one-name-per-line import, each on its own line", () => {
    const source = 'import {\n  Html,\n  Text,\n} from "react-email";\n';
    expect(applyChange({ source, change: importChange({ source, components: ["Font", "Head"] }) })).toBe(
      'import {\n  Html,\n  Text,\n  Font,\n  Head,\n} from "react-email";\n',
    );
  });
});

const TAGS = ['<Font\n  fontFamily="Inter"\n/>', '<Font\n  fontFamily="Lora"\n/>'];

/** The source after putting the two test tags in its head. */
function withTags(source: string): string {
  return applyChange({ source, change: headChange({ source, tags: TAGS }) });
}

describe("headChange", () => {
  test("a head with children gets the tags after them", () => {
    const source = [
      "    <Html>",
      "      <Head>",
      "        <title>Hi</title>",
      "      </Head>",
      "      <Body />",
      "    </Html>",
    ].join("\n");
    expect(withTags(source)).toBe(
      [
        "    <Html>",
        "      <Head>",
        "        <title>Hi</title>",
        "        <Font",
        '          fontFamily="Inter"',
        "        />",
        "        <Font",
        '          fontFamily="Lora"',
        "        />",
        "      </Head>",
        "      <Body />",
        "    </Html>",
      ].join("\n"),
    );
  });

  test("an empty head with a closing tag is filled", () => {
    const source = ["    <Html>", "      <Head></Head>", "      <Body />", "    </Html>"].join("\n");
    expect(withTags(source)).toBe(
      [
        "    <Html>",
        "      <Head>",
        "        <Font",
        '          fontFamily="Inter"',
        "        />",
        "        <Font",
        '          fontFamily="Lora"',
        "        />",
        "      </Head>",
        "      <Body />",
        "    </Html>",
      ].join("\n"),
    );
  });

  test("a self-closing head is opened up, keeping its attributes", () => {
    const source = ["<Html>", '  <Head id="top" />', "  <Body />", "</Html>"].join("\n");
    expect(withTags(source)).toBe(
      [
        "<Html>",
        '  <Head id="top">',
        "    <Font",
        '      fontFamily="Inter"',
        "    />",
        "    <Font",
        '      fontFamily="Lora"',
        "    />",
        "  </Head>",
        "  <Body />",
        "</Html>",
      ].join("\n"),
    );
  });

  test("a template with no head gets one right under its Html tag", () => {
    const source = ["    <Html>", "      <Body />", "    </Html>"].join("\n");
    expect(withTags(source)).toBe(
      [
        "    <Html>",
        "      <Head>",
        "        <Font",
        '          fontFamily="Inter"',
        "        />",
        "        <Font",
        '          fontFamily="Lora"',
        "        />",
        "      </Head>",
        "      <Body />",
        "    </Html>",
      ].join("\n"),
    );
  });

  test("an Html tag with attributes gets the head after the whole tag", () => {
    const source = ['<Html lang="en">', "  <Body />", "</Html>"].join("\n");
    expect(withTags(source)).toBe(
      [
        '<Html lang="en">',
        "  <Head>",
        "    <Font",
        '      fontFamily="Inter"',
        "    />",
        "    <Font",
        '      fontFamily="Lora"',
        "    />",
        "  </Head>",
        "  <Body />",
        "</Html>",
      ].join("\n"),
    );
  });

  test("a Heading is not a head: it is left alone and a head is added", () => {
    const source = ["<Html>", "  <Body>", "    <Heading>Hi</Heading>", "  </Body>", "</Html>"].join("\n");
    expect(withTags(source)).toBe(
      [
        "<Html>",
        "  <Head>",
        "    <Font",
        '      fontFamily="Inter"',
        "    />",
        "    <Font",
        '      fontFamily="Lora"',
        "    />",
        "  </Head>",
        "  <Body>",
        "    <Heading>Hi</Heading>",
        "  </Body>",
        "</Html>",
      ].join("\n"),
    );
  });

  test("a template indented with tabs is indented with tabs", () => {
    const source = ["\t\t<Html>", "\t\t\t<Body />", "\t\t</Html>"].join("\n");
    expect(withTags(source)).toBe(
      [
        "\t\t<Html>",
        "\t\t\t<Head>",
        "\t\t\t\t<Font",
        '\t\t\t\t  fontFamily="Inter"',
        "\t\t\t\t/>",
        "\t\t\t\t<Font",
        '\t\t\t\t  fontFamily="Lora"',
        "\t\t\t\t/>",
        "\t\t\t</Head>",
        "\t\t\t<Body />",
        "\t\t</Html>",
      ].join("\n"),
    );
  });

  test("a template with no Html has nowhere to put a head", () => {
    expect(headChange({ source: "<Body>\n  <Heading>Hi</Heading>\n</Body>", tags: TAGS })).toBeNull();
  });

  test("the tag range points at the tags inside the inserted text", () => {
    const change = headChange({ source: "<Html>\n</Html>", tags: TAGS });
    expect(change?.insert.slice(change.tagRange.from, change.tagRange.to)).toBe(
      '    <Font\n      fontFamily="Inter"\n    />\n    <Font\n      fontFamily="Lora"\n    />'.trimStart(),
    );
  });
});

describe("applyChange", () => {
  test("inserts at the position, and leaves the source alone for no change", () => {
    expect(applyChange({ source: "abcd", change: { at: 2, insert: "--" } })).toBe("ab--cd");
    expect(applyChange({ source: "abcd", change: null })).toBe("abcd");
  });

  test("replaces the range up to `to`", () => {
    expect(applyChange({ source: "abcd", change: { at: 1, to: 3, insert: "--" } })).toBe("a--d");
  });
});
