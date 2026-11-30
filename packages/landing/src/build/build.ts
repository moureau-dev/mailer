import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PAGES, pageFile, renderPage, type Assets } from "../pages/index.ts";

const SRC = join(import.meta.dir, "..");
const PACKAGE = join(SRC, "..");
/** The address the built assets are served from. */
const PUBLIC = "/assets/";

export interface BuiltSite {
  /** Each page's file, relative to the output folder. */
  pages: string[];
  assets: Assets;
}

/** Writes `bytes` as `<stem>-<hash>.<ext>` under `assets/` and returns its public address. */
function writeHashed({
  outDir,
  stem,
  ext,
  bytes,
}: {
  outDir: string;
  stem: string;
  ext: string;
  bytes: Uint8Array | string;
}): string {
  const name = `${stem}-${Bun.hash(bytes).toString(36).slice(0, 8)}.${ext}`;
  writeFileSync(join(outDir, "assets", name), bytes);
  return `${PUBLIC}${name}`;
}

/** The pages' stylesheet: Tailwind over `src/pages` only, minified. */
function stylesheet(): string {
  const temp = mkdtempSync(join(tmpdir(), "mailer-landing-"));
  const out = join(temp, "landing.css");
  try {
    const run = Bun.spawnSync({
      cmd: [process.execPath, "x", "tailwindcss", "-i", join(SRC, "styles.css"), "-o", out, "--minify"],
      cwd: PACKAGE,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (run.exitCode !== 0) throw new Error(`tailwind failed: ${run.stderr.toString()}`);
    return readFileSync(out, "utf8");
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/**
 * Renders the public pages to complete HTML files under `outDir`, with one
 * stylesheet, the two fonts and the icon, each named by a hash of its content
 * so the server can keep them cached for good.
 */
export async function buildSite({ outDir }: { outDir: string }): Promise<BuiltSite> {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(join(outDir, "assets"), { recursive: true });

  const sans = writeHashed({
    outDir,
    stem: "Geist-Variable",
    ext: "woff2",
    bytes: readFileSync(join(SRC, "fonts", "Geist-Variable.woff2")),
  });
  const mono = writeHashed({
    outDir,
    stem: "GeistMono-Variable",
    ext: "woff2",
    bytes: readFileSync(join(SRC, "fonts", "GeistMono-Variable.woff2")),
  });
  const css = stylesheet()
    .replaceAll(/url\("?#geist-sans"?\)/g, `url("${sans}")`)
    .replaceAll(/url\("?#geist-mono"?\)/g, `url("${mono}")`);

  const assets: Assets = {
    stylesheet: writeHashed({ outDir, stem: "landing", ext: "css", bytes: css }),
    fonts: [sans, mono],
    icon: writeHashed({ outDir, stem: "icon", ext: "svg", bytes: readFileSync(join(SRC, "icons", "icon.svg")) }),
  };

  const pages: string[] = [];
  for (const page of PAGES) {
    const file = pageFile(page);
    mkdirSync(dirname(join(outDir, file)), { recursive: true });
    writeFileSync(join(outDir, file), renderPage({ page, assets }));
    pages.push(file);
  }
  return { pages, assets };
}
