import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Finishes a client build: puts the icon and the fonts at stable paths under
 * /app, and points the page and the stylesheet at them rather than at the
 * hashed copies the bundler made.
 */

const root = join(import.meta.dir, "..");
const dist = join(root, "dist");

mkdirSync(join(dist, "fonts"), { recursive: true });

cpSync(join(root, "public", "icon.svg"), join(dist, "icon.svg"));
cpSync(join(root, "src", "fonts", "Geist-Variable.woff2"), join(dist, "fonts", "Geist-Variable.woff2"));
cpSync(join(root, "src", "fonts", "GeistMono-Variable.woff2"), join(dist, "fonts", "GeistMono-Variable.woff2"));

const page = join(dist, "index.html");
writeFileSync(
  page,
  readFileSync(page, "utf8").replace(
    /<link rel="icon"[^>]*>/,
    '<link rel="icon" href="/app/icon.svg" type="image/svg+xml" />',
  ),
);

for (const name of readdirSync(dist)) {
  if (/^index-.*\.css$/.test(name)) {
    const file = join(dist, name);
    writeFileSync(
      file,
      readFileSync(file, "utf8")
        .replaceAll(/url\("?#geist-sans"?\)/g, 'url("/app/fonts/Geist-Variable.woff2")')
        .replaceAll(/url\("?#geist-mono"?\)/g, 'url("/app/fonts/GeistMono-Variable.woff2")'),
    );
  }
  if (/^icon-.*\.svg$/.test(name)) rmSync(join(dist, name));
}
