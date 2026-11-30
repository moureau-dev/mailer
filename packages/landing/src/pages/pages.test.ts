import { describe, expect, test } from "bun:test";
import { renderPage, type Assets } from "./pages.tsx";
import { PAGES, pageFile, pagePath, type Page } from "./site.ts";

const ASSETS: Assets = {
  stylesheet: "/assets/landing-abc.css",
  fonts: ["/assets/Geist-Variable-abc.woff2", "/assets/GeistMono-Variable-abc.woff2"],
  icon: "/assets/icon-abc.svg",
};

const LANDING: Page = { kind: "landing" };
const NOT_INVITED: Page = { kind: "not-invited" };

const render = (page: Page) => renderPage({ page, assets: ASSETS });

describe("the public pages", () => {
  test("each page is a complete document with a title, a description, the stylesheet, the icon and both fonts", () => {
    for (const page of PAGES) {
      const html = render(page);
      expect(html).toStartWith("<!doctype html>");
      expect(html).toContain('<html lang="en">');
      expect(html).toMatch(/<title>[^<]+<\/title>/);
      expect(html).toMatch(/<meta name="description" content="[^"]+"/);
      expect(html).toContain(`href="${ASSETS.stylesheet}"`);
      expect(html).toContain(`href="${ASSETS.icon}"`);
      for (const font of ASSETS.fonts) expect(html).toContain(`href="${font}"`);
    }
  });

  test("the landing links into the app, to llms.txt and to the source, and shows the SDK call", () => {
    const html = render(LANDING);
    expect(html).toContain('href="/app"');
    expect(html).toContain('href="/llms.txt"');
    expect(html).toContain('href="https://github.com/moureau-dev/mailer"');
    expect(html).toContain("mailer.emails.send");
  });

  test("the not-invited page logs out and is not indexed", () => {
    const html = render(NOT_INVITED);
    expect(html).toContain('href="/app/auth/logout"');
    expect(html).toContain("Log out");
    expect(html).toContain('content="noindex"');
    expect(html).not.toContain('href="/app"');
    expect(html).not.toContain("Log in");
  });

  test("neither page ships a script", () => {
    for (const page of PAGES) expect(render(page)).not.toContain("<script");
  });

  test("the addresses map to their files", () => {
    expect(PAGES.map(pagePath)).toEqual(["/", "/not-invited"]);
    expect(PAGES.map(pageFile)).toEqual(["index.html", "not-invited/index.html"]);
  });
});
