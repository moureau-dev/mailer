/** The public pages: the landing and the invite-list notice. */
export type PageKind = "landing" | "not-invited";

/** One public page, named by its kind. */
export interface Page {
  kind: PageKind;
}

/** Every public page, each written to its own `index.html` in the build. */
export const PAGES: readonly Page[] = [{ kind: "landing" }, { kind: "not-invited" }];

/** The address of a page: `/` or `/not-invited`. */
export function pagePath(page: Page): string {
  return page.kind === "landing" ? "/" : "/not-invited";
}

/** The file of a page in the build, relative to its root. */
export function pageFile(page: Page): string {
  return page.kind === "landing" ? "index.html" : "not-invited/index.html";
}
