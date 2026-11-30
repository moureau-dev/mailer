# @mailer/server

The HTTP server and the command line. Everything it does to a template, a key or an email is a call into `@mailer/core`; this package holds the Elysia app, the middlewares that say who the caller is, the files it hands out, and the commands. Startup builds the real database, sign-in, renderer, relay and rate limit from the configuration.

## Layout

```
src/
  index.ts        the entry: `serve`, or one command from cli/
  server.ts       buildDeps and startServer: Bun.serve, the clean-up, the stop
  app.ts          the Elysia app, its three handler groups, and the exported `App` type
  api.ts          the types the client and the SDK import, and nothing else
  types.ts        ServerDeps and SitePaths
  testing.ts      the fixture the handler and app tests share
  middlewares/    the session and API key contexts, and the error shape
  handlers/
    public/       health, sign-in's config and logout, llms.txt, the site's files
    private/      templates, render, keys, emails and me, each behind a session
    v1/           the public send API, behind an API key
  services/site/  the landing's pages and the client's files
  cli/            the commands and the argument parser
```

## Routes

| Method and path | Who may call it | What it does |
| --- | --- | --- |
| `DELETE /api/images/:id` | Signed in and invited | Removes an image from the gallery and asks storage to delete its file. |
| `DELETE /api/keys/:id` | Signed in and invited | Deletes a key. |
| `DELETE /api/templates/:id` | Signed in and invited | Deletes a template. |
| `GET /` | Nobody | The landing page. |
| `GET /api/auth/config` | Nobody | The Basebox public key and base URL the browser signs in with. |
| `GET /api/emails/` | Signed in and invited | One page of the send log, filtered by page, page size, status, template and key. |
| `GET /api/emails/:id` | Signed in and invited | One row of the send log. |
| `GET /api/images/` | Signed in and invited | One page of the gallery, with a search, each image with the number of templates that use it. |
| `GET /api/images/:id` | Signed in and invited | One image and the templates that use it. |
| `GET /api/keys/` | Signed in and invited | Every key, without a secret. |
| `GET /api/me` | Signed in and invited | The signed-in person's id, email and name. |
| `GET /api/templates/` | Signed in and invited | Every template. |
| `GET /api/templates/:id` | Signed in and invited | One template. |
| `GET /app` | Nobody | The dashboard's `index.html`. |
| `GET /app/*` | Nobody | The dashboard's `index.html`, so a reload works; the files under it are read from the client build. |
| `GET /assets/*` | Nobody | The landing's hashed files. |
| `GET /health` | Nobody | `{ ok: true }`. |
| `GET /llms.txt` | Nobody | The AI reference guide. |
| `GET /not-invited` | Nobody | The landing's not-invited page. |
| `GET /v1/emails/:id` | API key | One email the key sent. |
| `PATCH /api/images/:id` | Signed in and invited | Sets an image's alt text. |
| `POST /api/auth/logout` | Nobody | Forgets the server's cached copy of the session. |
| `POST /api/images/` | Signed in and invited | Starts an upload: checks the file's type and size, and answers with the address the browser sends the bytes to. |
| `POST /api/images/:id/confirm` | Signed in and invited | Finishes an upload once the file is in storage. |
| `POST /api/keys/` | Signed in and invited | Creates a key and returns its secret once. |
| `POST /api/keys/:id/rotate` | Signed in and invited | Rotates a key and returns the new secret once. |
| `POST /api/render` | Signed in and invited | Renders an unsaved template source with its subject and values. |
| `POST /api/templates/` | Signed in and invited | Creates a template, after rendering it with its sample values. |
| `POST /api/templates/test` | Signed in and invited | Sends a template as the editor holds it, saved or not, to the signed-in address with a `[TEST] ` subject, with the sample values or the ones given, as the caller or as an API key named by `apiKeyId`. |
| `POST /v1/emails/` | API key | Sends a message through the pipeline as that key. |
| `PUT /api/templates/:id` | Signed in and invited | Updates a template, after rendering it with its sample values. |

The list is the `ROUTES` table in `src/app.test.ts`, which fails when the mounted routes and the table differ.

## Who the caller is

`sessionContext` resolves the dashboard caller once per request. `platform/auth` in core verifies the Basebox session and caches it; the allowlist is checked on every request. No session, or one Basebox rejects, is `UNAUTHORIZED` with status 401. A signed-in person who is not on the invite list is `NOT_INVITED` with status 403.

`apiKeyContext` reads the bearer token and verifies it through `verifyKey` in `mail/keys`. A missing, malformed, rotated or deleted key is `INVALID_API_KEY` with status 401 and one message for all four. Every `/v1` route reads `apiKey`.

The two contexts are separate: an API key opens nothing on the dashboard, and a Basebox session is not an API key.

## Errors

Every refusal leaves through `errorShape` as `{ error, code, details? }`, typed as `ErrorBody`. A handler throws a `MailerError` from core and never builds a refusal by hand. `details` is present only when it holds something, and a rate limit also sets `retry-after`.

A request whose body fails its TypeBox schema answers `VALIDATION` with status 400, and an unreadable JSON body answers the same code. An address that matches no route answers `NOT_FOUND` with status 404 and `cache-control: no-store`, so a proxy does not keep a miss. Any other error is logged and answered as `INTERNAL` with status 500, without its message. Nothing under `/api` or `/v1` is cached, whether it works or not.

## Pages and files

`services/site` answers the addresses that are not the API:

| Address | Answer | Caching |
| --- | --- | --- |
| `/`, `/not-invited` | The landing's `index.html` and `not-invited/index.html`. | `no-cache` |
| `/assets/*` | The landing's hashed files. | One year, immutable |
| `/app` and anything else under `/app` | The client's `index.html`. | `no-cache` |
| `/app/assets/*` | The client's hashed bundles and stylesheets. | One year, immutable |
| `/app/fonts/*` | The client's Geist and Geist Mono files. | One year, immutable |
| `/app/icon.svg` | The client's icon. | One hour |

A missing file under `/assets`, `/app/assets` or `/app/fonts` is a 404. A path segment that could leave its folder is refused the same way. `defaultPaths` reads the two builds from `packages/landing/dist` and `packages/client/dist`, and the guide from `llms.txt` at the repository root; `SitePaths` in `types.ts` moves them.

`/llms.txt` is served by its own handler as `text/plain`, cached for 300 seconds. The file is read on the first request and kept, so a file that appears after startup is still served.

## The client's and the SDK's types

`src/api.ts` re-exports the `App` type, `ErrorBody`, and the core domain types the two callers need. The client and the SDK import them from `@mailer/api` with `import type` only, so the import is erased at build time and nothing from this package reaches either bundle.

## Startup

`buildDeps` builds the database, sign-in, the render worker, the relay transport, the gallery's storage and the rate limiter. The render worker starts at once and keeps a second one loaded, so neither the first render nor the one after a failed render waits for a worker to load. It refuses a configuration with no `basebox`, `from` or `smtp` section, a `MAILER_DEFAULT_FROM` that is not on a `MAILER_FROM_DOMAINS` domain, and a `BB_ANON_KEY` the Basebox SDK cannot decode; each refusal is a `ConfigError` that names the variable.

`startServer` prunes the send log, the session cache and the uploads that were never finished at once and then once a day, creates the app, and starts `Bun.serve`. `stop` clears the timer, stops the server, and closes the render worker, the relay connection and the database. The entry answers `SIGINT` and `SIGTERM` with that stop.

## The command line

The usage from `cli/commands.ts`:

```
keys list
keys create <name>
keys rotate <id>
keys delete <id>
send --to <address> [--to ...] [--cc ...] [--bcc ...] [--from <address>] [--reply-to <address>] --template <slug> [--var name=value ...] [--subject <text>]
send --to <address> [--to ...] [--cc ...] [--bcc ...] [--from <address>] [--reply-to <address>] --subject <text> (--html <html> or --text <text>)
render --template <slug> [--var name=value ...] [--text]
prune
serve
```

Everything but `serve` is a thin call into core and runs without the server. `keys create` prints the secret and is how a fresh instance gets its first key. `render` prints HTML, or plain text with `--text`. `prune` deletes log rows and sessions past their retention. The parser, the factories a test replaces and the exit codes are in [`src/cli/README.md`](src/cli/README.md).

## Tests

`testing.ts` is the fixture the handler tests share. `testDeps` gives a fresh temporary SQLite database, the fake verifier with only Ana on the allowlist, an in-memory transport, a fake renderer and a limit of three sends a minute on a clock the test moves by hand. `SESSIONS` holds the fake verifier's two session ids: Ana, who is invited, and Bob, who is signed in but not invited. `mount` puts one handler module behind the real error shape, and `call` sends a request without a socket, with an optional bearer token and JSON body.

```sh
bun test packages/server
```

## Run

From the repository root:

```sh
bun run serve
bun run dev
bun run mailer <command>
```

`serve` starts the server, `dev` restarts it on change, and `mailer` runs one command.
