# @mailer/landing

The public pages of the mailer, rendered with React to complete HTML files at build time. No React runs in the browser and the pages carry no script.

| Address | Page |
| --- | --- |
| `/` | The landing page: what the mailer does and the way in. |
| `/not-invited` | The page an account off the invite list is sent to. |

`bun run build` writes `dist/`: both pages as `index.html` files and, under `dist/assets/`, one stylesheet, the two Geist fonts and the icon, each named by a hash of its content so they can be cached for good.

"Log in" is a link to `/app`; "Log out" on the not-invited page is a link to `/app/auth/logout`. The pages import nothing of ours. `src/styles.css` is dark only: it carries the tokens and classes these two pages use, with the brand blue in `--brand`.

## Structure

```
scripts/build.ts  writes dist/
src/
  pages/      the pages and their parts (Landing, NotInvited, PublicHeader,
              SquareAction), site.ts (the addresses) and pages.tsx (one page
              as a complete file)
  build/      buildSite: Tailwind over pages/, the hashed files
  styles.css  the pages' tokens and classes
  fonts/      Geist and Geist Mono, and their licence
  icons/      the icon
```
