import { renderToStaticMarkup } from "react-dom/server";
import { Landing } from "./Landing.tsx";
import { NotInvited } from "./NotInvited.tsx";
import { pagePath, type Page } from "./site.ts";

/** The built files a page links to, as the addresses the server answers them at. */
export interface Assets {
  stylesheet: string;
  fonts: string[];
  icon: string;
}

const THEME = "#080808";

function Document({ page, assets }: { page: Page; assets: Assets }) {
  const title = page.kind === "landing" ? "Mailer · Transactional email" : "Not invited · Mailer";
  const description =
    page.kind === "landing"
      ? "Email templates, API keys and sending, on your own relay."
      : "This account is not on the invite list.";
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <title>{title}</title>
        <meta name="description" content={description} />
        {page.kind === "not-invited" && <meta name="robots" content="noindex" />}
        <link rel="canonical" href={pagePath(page)} />
        <meta name="color-scheme" content="dark" />
        <meta name="theme-color" content={THEME} />
        <link rel="icon" href={assets.icon} type="image/svg+xml" />
        {assets.fonts.map((font) => (
          <link key={font} rel="preload" href={font} as="font" type="font/woff2" crossOrigin="anonymous" />
        ))}
        <link rel="stylesheet" href={assets.stylesheet} />
      </head>
      <body>{page.kind === "landing" ? <Landing /> : <NotInvited />}</body>
    </html>
  );
}

/** One public page as a complete HTML file. */
export function renderPage({ page, assets }: { page: Page; assets: Assets }): string {
  return `<!doctype html>${renderToStaticMarkup(<Document page={page} assets={assets} />)}`;
}
