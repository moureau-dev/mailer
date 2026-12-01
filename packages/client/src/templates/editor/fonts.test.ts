import { describe, expect, test } from "bun:test";
import {
  defaultWeights,
  FONT_FAMILIES,
  fontTags,
  latinFiles,
  matchingFamilies,
  resolveFont,
  sampleStylesheetUrl,
  stylesheetUrl,
  type FontFamily,
} from "./fonts.ts";

// A real css2 answer for PT Serif at 400, 700 and italic 400, trimmed to a few subsets and short unicode ranges.
const ITALIC_400 = `/* latin */
@font-face {
  font-family: 'PT Serif';
  font-style: italic;
  font-weight: 400;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/ptserif/v19/EJRTQgYoZZY2vCFuvAFT_r21cg.woff2) format('woff2');
  unicode-range: U+0000-00FF, ...;
}
`;
const REGULAR_400 = `/* cyrillic */
@font-face {
  font-family: 'PT Serif';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/ptserif/v19/EJRVQgYoZZY2vCFuvAFSzr-tdg.woff2) format('woff2');
  unicode-range: U+0301, ...;
}
/* latin-ext */
@font-face {
  font-family: 'PT Serif';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/ptserif/v19/EJRVQgYoZZY2vCFuvAFYzr-tdg.woff2) format('woff2');
  unicode-range: U+0100-02BA, ...;
}
/* latin */
@font-face {
  font-family: 'PT Serif';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/ptserif/v19/EJRVQgYoZZY2vCFuvAFWzr8.woff2) format('woff2');
  unicode-range: U+0000-00FF, ...;
}
`;
const BOLD_700 = `/* cyrillic */
@font-face {
  font-family: 'PT Serif';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/ptserif/v19/EJRSQgYoZZY2vCFuvAnt66qWVyvHpA.woff2) format('woff2');
  unicode-range: U+0301, ...;
}
/* latin-ext */
@font-face {
  font-family: 'PT Serif';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/ptserif/v19/EJRSQgYoZZY2vCFuvAnt66qcVyvHpA.woff2) format('woff2');
  unicode-range: U+0100-02BA, ...;
}
/* latin */
@font-face {
  font-family: 'PT Serif';
  font-style: normal;
  font-weight: 700;
  font-display: swap;
  src: url(https://fonts.gstatic.com/s/ptserif/v19/EJRSQgYoZZY2vCFuvAnt66qSVys.woff2) format('woff2');
  unicode-range: U+0000-00FF, ...;
}
`;
const ANSWER = ITALIC_400 + REGULAR_400 + BOLD_700;

const LATIN_400 = "https://fonts.gstatic.com/s/ptserif/v19/EJRVQgYoZZY2vCFuvAFWzr8.woff2";
const LATIN_700 = "https://fonts.gstatic.com/s/ptserif/v19/EJRSQgYoZZY2vCFuvAnt66qSVys.woff2";

const PT_SERIF: FontFamily = { family: "PT Serif", category: "serif", weights: [400, 700] };
const INTER: FontFamily = { family: "Inter", category: "sans-serif", weights: [100, 400, 700, 900] };
const MONO: FontFamily = { family: "Mono", category: "monospace", weights: [300, 400, 500] };
const DISPLAY: FontFamily = { family: "Display", category: "serif", weights: [500, 600] };

describe("FONT_FAMILIES", () => {
  test("every family has a unique name and ascending weights", () => {
    const names = FONT_FAMILIES.map((font) => font.family);
    expect(new Set(names).size).toBe(names.length);
    for (const font of FONT_FAMILIES) {
      expect(font.weights.length).toBeGreaterThan(0);
      expect([...font.weights].sort((a, b) => a - b)).toEqual([...font.weights]);
      expect(new Set(font.weights).size).toBe(font.weights.length);
    }
  });
});

describe("matchingFamilies", () => {
  const families = [INTER, MONO, PT_SERIF];

  test("matches ignoring case and the spaces around the query", () => {
    expect(matchingFamilies({ families, query: "  pt SER " })).toEqual([PT_SERIF]);
  });

  test("an empty query matches every family", () => {
    expect(matchingFamilies({ families, query: " " })).toEqual(families);
  });

  test("a query nothing matches gives no family", () => {
    expect(matchingFamilies({ families, query: "garamond" })).toEqual([]);
  });
});

describe("defaultWeights", () => {
  test("a family with 400 and 700 gets both", () => {
    expect(defaultWeights(INTER)).toEqual([400, 700]);
  });

  test("a family without 700 gets 400 alone", () => {
    expect(defaultWeights(MONO)).toEqual([400]);
  });

  test("a family without 400 gets its first weight", () => {
    expect(defaultWeights(DISPLAY)).toEqual([500]);
  });
});

describe("stylesheetUrl", () => {
  test("a two-word family is joined with a plus", () => {
    expect(stylesheetUrl({ family: "Open Sans", weights: [400, 700] })).toBe(
      "https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;700&display=swap",
    );
  });

  test("weights given out of order and twice are sorted and listed once", () => {
    expect(stylesheetUrl({ family: "Inter", weights: [700, 400, 700, 100] })).toBe(
      "https://fonts.googleapis.com/css2?family=Inter:wght@100;400;700&display=swap",
    );
  });
});

describe("sampleStylesheetUrl", () => {
  test("names every family once and limits the text to the characters of the names", () => {
    const families = [INTER, PT_SERIF, DISPLAY];
    const url = new URL(sampleStylesheetUrl(families));
    expect(url.origin + url.pathname).toBe("https://fonts.googleapis.com/css2");
    expect(url.searchParams.getAll("family")).toEqual(["Inter:wght@400", "PT Serif:wght@400", "Display:wght@500"]);
    const text = url.searchParams.get("text") ?? "";
    for (const character of "InterPT SerifDisplay") expect(text).toContain(character);
  });
});

describe("latinFiles", () => {
  test("picks the latin file of each weight, not the latin-ext or cyrillic one", () => {
    expect(latinFiles(ANSWER)).toEqual([
      { weight: 400, url: LATIN_400 },
      { weight: 700, url: LATIN_700 },
    ]);
  });

  test("skips the italic block", () => {
    expect(latinFiles(ITALIC_400)).toEqual([]);
  });

  test("lists the files ascending by weight", () => {
    expect(latinFiles(BOLD_700 + REGULAR_400).map((file) => file.weight)).toEqual([400, 700]);
  });

  test("an answer with no latin block gives no file", () => {
    const withoutLatin = ANSWER.replace(/\/\* latin \*\/\n@font-face \{[^}]*\}\n/g, "");
    expect(withoutLatin).toContain("/* latin-ext */");
    expect(latinFiles(withoutLatin)).toEqual([]);
  });
});

describe("fontTags", () => {
  test("one tag per file with the family, the weight, the address and the fallbacks", () => {
    const files = [
      { weight: 400, url: "https://fonts.gstatic.com/a.woff2" },
      { weight: 700, url: "https://fonts.gstatic.com/b.woff2" },
    ];
    expect(fontTags({ font: INTER, files })).toEqual([
      [
        "<Font",
        '  fontFamily="Inter"',
        '  fallbackFontFamily={["Arial", "Helvetica", "sans-serif"]}',
        '  webFont={{ url: "https://fonts.gstatic.com/a.woff2", format: "woff2" }}',
        "  fontWeight={400}",
        '  fontStyle="normal"',
        "/>",
      ].join("\n"),
      [
        "<Font",
        '  fontFamily="Inter"',
        '  fallbackFontFamily={["Arial", "Helvetica", "sans-serif"]}',
        '  webFont={{ url: "https://fonts.gstatic.com/b.woff2", format: "woff2" }}',
        "  fontWeight={700}",
        '  fontStyle="normal"',
        "/>",
      ].join("\n"),
    ]);
  });

  test("a serif family gets the serif fallbacks", () => {
    const [tag] = fontTags({ font: PT_SERIF, files: [{ weight: 400, url: LATIN_400 }] });
    expect(tag).toContain('fallbackFontFamily={["Georgia", "Times New Roman", "serif"]}');
  });
});

describe("resolveFont", () => {
  test("asks for the family's stylesheet and returns one tag per weight", async () => {
    const asked: string[] = [];
    const tags = await resolveFont({
      font: PT_SERIF,
      weights: [700, 400],
      load: async (url) => {
        asked.push(url);
        return ANSWER;
      },
    });
    expect(asked).toEqual([stylesheetUrl({ family: "PT Serif", weights: [400, 700] })]);
    expect(tags).toEqual(
      fontTags({
        font: PT_SERIF,
        files: [
          { weight: 400, url: LATIN_400 },
          { weight: 700, url: LATIN_700 },
        ],
      }),
    );
  });

  test("a request that fails says Google Fonts could not be reached", async () => {
    const failing = resolveFont({
      font: PT_SERIF,
      weights: [400],
      load: () => Promise.reject(new Error("offline")),
    });
    await expect(failing).rejects.toThrow(
      "Google Fonts could not be reached. Check your connection and try again.",
    );
  });

  test("an answer missing a chosen weight names the family and the weight", async () => {
    const missing = resolveFont({ font: PT_SERIF, weights: [400, 700], load: async () => REGULAR_400 });
    await expect(missing).rejects.toThrow("Google Fonts has no file for PT Serif at 700.");
  });
});
