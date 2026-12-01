/** A Google Fonts family the picker offers. */
export interface FontFamily {
  /** The family's name as Google spells it, for example "Open Sans". */
  family: string;
  category: "sans-serif" | "serif" | "monospace";
  /** The upright weights Google serves for it, ascending. */
  weights: readonly number[];
}

/** One weight of a family and the address of its font file. */
export interface FontFile {
  weight: number;
  url: string;
}

const STYLESHEET_API = "https://fonts.googleapis.com/css2";
const UNREACHABLE = "Google Fonts could not be reached. Check your connection and try again.";

/** The families the font picker offers, sorted by name, each with the weights Google serves. */
export const FONT_FAMILIES: readonly FontFamily[] = [
  { family: "DM Sans", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "DM Serif Display", category: "serif", weights: [400] },
  { family: "EB Garamond", category: "serif", weights: [400, 500, 600, 700, 800] },
  { family: "Figtree", category: "sans-serif", weights: [300, 400, 500, 600, 700, 800, 900] },
  { family: "Fraunces", category: "serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Geist", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Geist Mono", category: "monospace", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "IBM Plex Mono", category: "monospace", weights: [100, 200, 300, 400, 500, 600, 700] },
  { family: "IBM Plex Sans", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700] },
  { family: "Inter", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "JetBrains Mono", category: "monospace", weights: [100, 200, 300, 400, 500, 600, 700, 800] },
  { family: "Lato", category: "sans-serif", weights: [100, 300, 400, 700, 900] },
  { family: "Libre Baskerville", category: "serif", weights: [400, 500, 600, 700] },
  { family: "Lora", category: "serif", weights: [400, 500, 600, 700] },
  { family: "Manrope", category: "sans-serif", weights: [200, 300, 400, 500, 600, 700, 800] },
  { family: "Merriweather", category: "serif", weights: [300, 400, 500, 600, 700, 800, 900] },
  { family: "Montserrat", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Noto Sans", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Noto Serif", category: "serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Nunito", category: "sans-serif", weights: [200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Nunito Sans", category: "sans-serif", weights: [200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Open Sans", category: "sans-serif", weights: [300, 400, 500, 600, 700, 800] },
  { family: "Outfit", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Playfair Display", category: "serif", weights: [400, 500, 600, 700, 800, 900] },
  { family: "Plus Jakarta Sans", category: "sans-serif", weights: [200, 300, 400, 500, 600, 700, 800] },
  { family: "Poppins", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "PT Serif", category: "serif", weights: [400, 700] },
  { family: "Raleway", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Roboto", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Roboto Mono", category: "monospace", weights: [100, 200, 300, 400, 500, 600, 700] },
  { family: "Rubik", category: "sans-serif", weights: [300, 400, 500, 600, 700, 800, 900] },
  { family: "Source Sans 3", category: "sans-serif", weights: [200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Source Serif 4", category: "serif", weights: [200, 300, 400, 500, 600, 700, 800, 900] },
  { family: "Space Grotesk", category: "sans-serif", weights: [300, 400, 500, 600, 700] },
  { family: "Space Mono", category: "monospace", weights: [400, 700] },
  { family: "Work Sans", category: "sans-serif", weights: [100, 200, 300, 400, 500, 600, 700, 800, 900] },
];

const WEIGHT_NAMES: Readonly<Record<number, string>> = {
  100: "Thin",
  200: "Extra light",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "Semibold",
  700: "Bold",
  800: "Extra bold",
  900: "Black",
};

const FALLBACKS: Readonly<Record<FontFamily["category"], readonly string[]>> = {
  "sans-serif": ["Arial", "Helvetica", "sans-serif"],
  serif: ["Georgia", "Times New Roman", "serif"],
  monospace: ["monospace"],
};

/** The families whose name contains the query, ignoring case and surrounding spaces. An empty query matches all. */
export function matchingFamilies({ families, query }: { families: readonly FontFamily[]; query: string }): FontFamily[] {
  const wanted = query.trim().toLowerCase();
  return families.filter((font) => font.family.toLowerCase().includes(wanted));
}

/** The weights the picker checks first: 400 and 700 when the family has both, 400 alone without 700, or its first weight without 400. */
export function defaultWeights(font: FontFamily): number[] {
  if (!font.weights.includes(400)) return font.weights.slice(0, 1);
  return font.weights.includes(700) ? [400, 700] : [400];
}

/** A weight with its usual name, for example "700 Bold". */
export function weightLabel(weight: number): string {
  const name = WEIGHT_NAMES[weight];
  return name ? `${weight} ${name}` : String(weight);
}

/** The fonts a mail client shows when it does not load web fonts. The first is the one Outlook uses. */
export function fallbackFonts(font: FontFamily): string[] {
  return [...FALLBACKS[font.category]];
}

/** A family name as the css2 API spells it in a query: spaces become `+`. */
function familyParameter(family: string): string {
  return encodeURIComponent(family).replace(/%20/g, "+");
}

/** The Google Fonts stylesheet of a family at some weights, sorted ascending and without repeats. */
export function stylesheetUrl({ family, weights }: { family: string; weights: readonly number[] }): string {
  const sorted = [...new Set(weights)].sort((a, b) => a - b);
  return `${STYLESHEET_API}?family=${familyParameter(family)}:wght@${sorted.join(";")}&display=swap`;
}

/**
 * One small stylesheet that draws each family's name in that family: weight
 * 400, or the family's first weight, limited to the characters of the names.
 */
export function sampleStylesheetUrl(families: readonly FontFamily[]): string {
  const query = families.map((font) => {
    const weight = font.weights.includes(400) ? 400 : (font.weights[0] ?? 400);
    return `family=${familyParameter(font.family)}:wght@${weight}`;
  });
  const characters = [...new Set(families.map((font) => font.family).join(""))].sort().join("");
  return `${STYLESHEET_API}?${query.join("&")}&text=${encodeURIComponent(characters)}&display=swap`;
}

const FONT_FACE = /\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g;

/**
 * The woff2 file of the `latin` block of each upright weight in a css2 answer,
 * ascending by weight. Other subsets, italic blocks and blocks without a woff2
 * file are left out.
 */
export function latinFiles(css: string): FontFile[] {
  const files = new Map<number, string>();
  for (const [, subset, body = ""] of css.matchAll(FONT_FACE)) {
    if (subset !== "latin") continue;
    const style = /font-style:\s*([\w-]+)/.exec(body)?.[1] ?? "normal";
    const weight = Number(/font-weight:\s*(\d+)/.exec(body)?.[1]);
    const url = /url\(\s*['"]?([^'")\s]+)['"]?\s*\)\s*format\(\s*['"]woff2['"]\s*\)/.exec(body)?.[1];
    if (style !== "normal" || !Number.isInteger(weight) || !url || files.has(weight)) continue;
    files.set(weight, url);
  }
  return [...files].map(([weight, url]) => ({ weight, url })).sort((a, b) => a.weight - b.weight);
}

/** One React Email `<Font />` tag per file, each a few lines long, for the template's head. */
export function fontTags({ font, files }: { font: FontFamily; files: readonly FontFile[] }): string[] {
  const fallbacks = fallbackFonts(font)
    .map((name) => JSON.stringify(name))
    .join(", ");
  return files.map((file) =>
    [
      "<Font",
      `  fontFamily=${JSON.stringify(font.family)}`,
      `  fallbackFontFamily={[${fallbacks}]}`,
      `  webFont={{ url: ${JSON.stringify(file.url)}, format: "woff2" }}`,
      `  fontWeight={${file.weight}}`,
      '  fontStyle="normal"',
      "/>",
    ].join("\n"),
  );
}

/** Reads a stylesheet, failing on an answer that is not a success. */
async function fetchText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Google Fonts answered ${response.status}.`);
  return response.text();
}

/**
 * The `<Font />` tags of a family at the chosen weights, with the file
 * addresses read from Google's stylesheet. Throws an `Error` whose message is
 * meant for the person when Google cannot be reached or lacks a weight.
 */
export async function resolveFont({
  font,
  weights,
  load = fetchText,
}: {
  font: FontFamily;
  weights: readonly number[];
  load?: (url: string) => Promise<string>;
}): Promise<string[]> {
  let css: string;
  try {
    css = await load(stylesheetUrl({ family: font.family, weights }));
  } catch {
    throw new Error(UNREACHABLE);
  }
  const files = latinFiles(css);
  const chosen = [...new Set(weights)].sort((a, b) => a - b).map((weight) => {
    const file = files.find((candidate) => candidate.weight === weight);
    if (!file) throw new Error(`Google Fonts has no file for ${font.family} at ${weight}.`);
    return file;
  });
  return fontTags({ font, files: chosen });
}
