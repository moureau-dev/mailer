# @mailer/client

The dashboard, a React single page application under `/app`. It is built to static files that the server hands out: one `index.html` for every address under `/app`, and hashed bundles, fonts and an icon beside it. It imports nothing of ours at runtime. The only thing it takes from the server is `import type` from `@mailer/api`, which is erased at build time.

`index.html` is at the package root, `src/main.tsx` is the entry, and `src/` holds the rest.

## Addresses

Every place is an address under `/app`, and `src/shell/places.ts` turns an address into a place and a place into an address.

| Address | Screen |
| --- | --- |
| `/app/auth` | Sign-in. |
| `/app/auth/logout` | Signs out and returns to `/`. |
| `/app/templates` | Templates. |
| `/app/templates/new` | The editor for a new template. |
| `/app/templates/<id>` | The editor for a stored template. |
| `/app/emails` | Emails. |
| `/app/emails/<id>` | One email. |
| `/app/images` | The image gallery. |
| `/app/keys` | API keys. |
| `/app/settings` | Settings. |
| Any other address under `/app` | Templates. |

`/not-invited` is the landing package's page, not one of the app's places. The app sends an account off the invite list there.

## Sign-in

`App.tsx` starts by asking `GET /api/auth/config` and hands the answer to `initAuth` in `auth.ts`, which builds `@moureau/basebox` with `LocalStorageSessionStore` from `session.ts`. With no session id the app shows `signin/`.

The one action of that screen calls `signIn` directly from the click handler, with nothing awaited first, because the SDK opens the Google window synchronously. A blocked window says so on the screen; a cancelled sign-in leaves the screen as it was.

A signed-in request carries the session id from the same store as a bearer token. `src/api.ts` adds it to every request, and `/api/me` tells the app who is here. A signed-in account the allowlist refuses is sent to `/not-invited`.

When any request finds the session gone (`UNAUTHORIZED`), `unwrap` reports it through `onAuthFailure`; the app forgets the session and shows the sign-in screen. If the visitor was somewhere else, `App.tsx` remembers that address in `sessionStorage` under `mailer.next` and returns there after signing in, through `takeNext` and its `/app` check. Signing out at `/app/auth/logout` calls the server first so it can forget its cached session, then ends the Basebox session, then clears the store, then replaces the page with `/`.

## Structure

```
src/
  main.tsx        the entry, in StrictMode and wrapped in MotionRoot
  App.tsx         the boot, the sign-in screen, the shell, and the screen the address names
  api.ts          the typed requests, unwrap and ApiError
  auth.ts         initAuth, signIn and signOut
  session.ts      the Basebox session store, and reading and forgetting its id
  styles.css      the theme tokens and the classes every screen shares
  assets.d.ts     the declaration for imported stylesheets
  components/     Action, ActionLink, ConfirmDialog, CopyButton, EmptyState,
                  ErrorNote, Field, MotionRoot, Screen, Skeleton, ListSkeleton,
                  StatusBadge, the time helpers, useLoad and the media query hooks
  emails/         the log and one email, with emails.ts for their logic
  images/         the gallery screen and the image picker, with images.ts and upload.ts for their logic
  keys/           the API key screen, with keys.ts for its logic
  settings/       the settings screen, with settings.ts for the theme options
  shell/          the frame and its tabs, the place parser, the router, the leave guard
  signin/         the sign-in screen
  templates/      the list and its search in list.ts
    editor/       the template editor, its draft, preview and save logic
  theme/          the saved theme choice and how it is applied
  fonts/          Geist and Geist Mono, and their licence
```

## Requests

`api.ts` builds `api` with Eden's `treaty` from the server's `App` type, against the current origin. When the page has no location it uses `http://localhost`. Dates are left as the unix seconds the types say they are, and no request type is written by hand: a route that changes is a compile error where it is used.

`unwrap` returns the data or throws an `ApiError` with the server's message, code and status. An unreachable server is `UNKNOWN` with status 0. A failure the caller should branch on keeps its code, such as `TEMPLATE_NOT_FOUND` or `EMAIL_NOT_FOUND`. The types are re-exported from `@mailer/api`.

## Templates

`TemplatesScreen` reads `GET /api/templates` and shows each template's name, slug, subject, variable count, and when and by whom it was updated. A search field appears once there are more than five, and matches every word against the name, slug and subject. The screen has the way to a new template. `list.ts` holds the search and the variable count, with their tests.

## The template editor

`TemplateEditor` takes an id, or none for a new template. A new one starts from the starter source in `draft.ts`: a complete React Email component with one required string variable, `name`, a subject with `{{name}}`, and a sample of `Ada`.

The form holds the name, slug, subject, optional From address, the TSX source in a CodeMirror editor, and a variables table. Each variable has a name, a type (`string`, `number`, `boolean` or `json`), whether it is required, and a sample as text. The slug follows the name until the person types one.

The preview asks `POST /api/render` once the typing pauses for 500 ms. An answer a newer request has overtaken is dropped. The panel has four tabs, Preview, HTML, Plain text and React, and a desktop or 375 px width for the first. The Preview tab draws the rendered HTML in an iframe with `sandbox=""`: a template is code, and its output must not run with the dashboard's access to the page or its session. Text the email gives no font is drawn in sans-serif, as mail clients draw it, not in the browser's serif; any font the email sets wins.

Saving does not start until the draft's own checks pass. The server stores only a template that renders with its sample values. A refusal names the field to show it beside, through `save.ts`. The editor asks before leaving with unsaved changes, both inside the app through the leave guard in `shell/guard.ts` and on a reload or a closed tab. Deleting asks for confirmation and returns to the list.

"Send test" opens a dialog that sends the template as it is in the editor, saved or not, to the signed-in address with `POST /api/templates/test`. It works on a new template before the first save; only a wrong subject, From, source or variable holds it back. The subject goes out starting with `[TEST] `. The dialog has one field per variable, starting from its sample, and a problem is shown beside the field it is about. When the instance has API keys, "Send as" chooses between the signed-in person and a key: a test sent as a key is logged under the key and the person, and counts toward the key's limit. `testSend.ts` holds the fields, the values, the choices and the request, with their tests.

"Insert font" opens a dialog of Google Fonts families, each drawn in its own font, and puts one React Email `<Font>` tag per chosen weight in the template's `<Head>`, adding the head and the imports when they are missing. The font files stay on Google's CDN; `fonts.ts` holds the catalogue and reads the file addresses from Google's stylesheet, and `insert.ts` decides where the tags go.

`draft.ts`, `preview.ts` and `save.ts` hold the logic and their tests.

## Emails

`EmailsScreen` reads the send log one page of 25 at a time, filtered by status and template. Each row shows the status, subject, first recipient and how many more, the template slug or "Raw content", who sent it, and how long ago. An email opens its own screen with From, To, Cc and Bcc, the template, the sender, the time, the message id, the email id, and the relay's error when it failed. Message bodies are not stored. "Sent" means the relay accepted the message; delivery is not tracked. A missing row says it may have been pruned. `emails.ts` holds the filters, the paging and the labels, with their tests.

## Images

`ImagesScreen` is the gallery: a grid of the images everyone invited shares, 24 to a page, with a search over filenames and alt texts. Upload takes PNG, JPEG, GIF and WebP up to 5 MB, from the file chooser or dropped on the screen. The browser sends the bytes straight to storage: the server is asked for an address first and told to confirm afterwards, and `upload.ts` holds those steps. An image opens a dialog with its address, the `<Img>` tag to paste, its alt text, the templates that use it, and delete. Deleting deletes the file too, so it stops showing in emails already sent; storage does that only for the person who uploaded it, and the screen says so when the file stays.

`ImagePicker` is the same grid in a dialog. The template editor opens it from "Insert image" and puts the chosen image's tag where the cursor is, adding `Img` to the template's `react-email` import when it is missing (`templates/editor/insert.ts`).

## API keys

`KeysScreen` lists every key with its masked prefix, when it was created and by whom, when it was last used, and when it was rotated. A form creates one with a name. Create and rotate both show the secret once, with a copy button, and say that it is not stored. Delete and rotate ask first. Emails a deleted key sent stay in the log. `keys.ts` holds the name check, the list changes and the secret panel's heading, with their tests.

## Settings

`SettingsScreen` chooses the theme, shows the signed-in address, and signs out through `/app/auth/logout`. It links to `/llms.txt`, the source, and the licence. `settings.ts` holds the three theme options and their help lines, with its tests.

## One system

Every screen is built from `components/`. `Screen` is the head of a screen, with an optional eyebrow, the title, a line of help and the screen's actions. `Action` and `ActionLink` are the one button in its three tones. `Field` wires a label, a hint and an error to its control. `ConfirmDialog` asks before something that cannot be undone. `CopyButton`, `EmptyState`, `ErrorNote`, `Skeleton`, `ListSkeleton`, `StatusBadge` and `MotionRoot` cover the rest. `useLoad` loads something when a screen appears and drops an answer that arrives after the screen left or its key changed. `time.ts` formats a unix time and how long ago it was.

The classes in `styles.css` carry the shared shape: `.screen-title`, `.help-text`, `.label-mono`, `.card-title`, `.card-text`, `.code-mono`, `.code-block`, `.badge-mono`, `.action`, `.action-secondary`, `.action-inline`, `.action-danger`, `.option-card`, `.field-input`, `.field-area`, `.field-select`, `.row-list`, `.row`, `.segment`, `.safe-top`, `.safe-bottom` and `.touch-target`.

Logic lives in plain `.ts` files with tests. Components are checked in a browser.

## Theme and fonts

Dark is the default. Light and system are the other choices, saved under `mailer.theme` in `localStorage`. The inline script in `index.html` reads that key and applies the theme before the first frame, so the page never flashes the wrong one, and it sets the browser colour to `#080808` for dark or `#f7f8f7` for light. `theme.ts` reads, saves and applies the choice, and follows the system while it is chosen.

The tokens are in `styles.css`. The brand is blue: `#5ba4ff` on dark and `#1d5fd6` on light, with a muted fill of the same colour for the selected and highlighted pieces. Geist and Geist Mono are variable fonts served from the app, under `/app/fonts/`, with their licence in `src/fonts/LICENSE.txt`. The build rewrites the stylesheet's `#geist-sans` and `#geist-mono` placeholders to those files, so no request goes to a font service.

## Build

```sh
bun run --filter @mailer/client build
```

The `build` script runs these steps:

1. `bun run css` runs Tailwind over `src/styles.css` into `src/generated.css`, which `main.tsx` imports.
2. `rm -rf dist`.
3. `bun build index.html` writes `dist/`, targeting the browser, minified and split, with `/app/assets/` as the public path.
4. `scripts/copyAssets.ts` copies `public/icon.svg` and the two fonts to `dist/icon.svg` and `dist/fonts/`, points the icon link in `dist/index.html` at `/app/icon.svg`, rewrites the font URLs in the hashed stylesheet, and removes the bundler's copy of the icon.

`dist/` holds `index.html`, the hashed JavaScript and CSS files, `icon.svg`, and `fonts/`. The server serves the page uncached and the hashed files and fonts for a year, so a new build reaches people through the page alone.

## Tests

```sh
bun test packages/client
```

The tests cover the place parser and the leave guard, the theme storage, the API error mapping, the time helpers, and the plain logic of each screen: the template search, the email filters and labels, the key list changes, the settings options, and the editor's draft, preview and save functions.
