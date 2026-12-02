# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Templates** — email templates written as React Email TSX in the dashboard,
  with declared variables (`string`, `number`, `boolean`, `json`), a subject
  that takes `{{variable}}` placeholders, and an optional From address. A
  template is stored only if it renders with its sample values.
- **Template editor** — a source editor with a live preview that follows the
  typing, a desktop and a mobile width, and the rendered HTML, the plain text
  and the React source one tab away, each with a copy button. The preview draws
  text that has no font of its own in sans-serif, as mail clients do. A template
  can be sent to the signed-in address as a test before it is saved, as it is
  in the editor, with its sample values or others typed for that send, as the
  signed-in person or as one of the API keys. The subject of a test starts with
  `[TEST] `. A saved template shows the code that sends it, with its sample
  values, as a call of the JavaScript SDK, a `fetch` or a curl command.
- **Render worker** — templates are compiled and rendered in a worker thread. A
  render that outlasts five seconds ends with its worker replaced, and a worker
  is recycled after 200 distinct sources. A render that fails takes its worker
  with it, so one template's mistake cannot break the next render, and the
  server keeps a second worker loaded to take over at once. A Tailwind colour
  class that is not a whole hex value is named in the error.
- **API keys** — created, rotated and deleted in the dashboard or with
  `mailer keys`. A key is shown once and stored as a SHA-256 hash; rotation
  replaces the secret at once.
- **Sending** — `POST /v1/emails` sends by template with variables, or raw HTML
  or text, through the configured SMTP relay. From addresses are limited to
  `MAILER_FROM_DOMAINS`, a send has at most 50 recipients, and each key is
  limited to `MAILER_RATE_LIMIT_PER_MINUTE` sends a minute.
- **Image gallery** — images are uploaded once in the dashboard, to Basebox's
  CDN, and shared by everyone invited. Each has a public address, an alt text
  and the list of templates that use it, and the template editor inserts one as
  an `<Img>` tag where the cursor is. PNG, JPEG, GIF and WebP, up to 5 MB.
- **Fonts** — the template editor puts a Google Fonts family in a template's
  head as React Email `<Font>` tags, one per chosen weight, with a fallback for
  the mail clients that do not load web fonts. The files stay on Google's CDN.
- **Send log** — every send is recorded as `sent` or `failed` with its
  recipients, subject, template and key, without its body, and pruned after
  `MAILER_LOG_RETENTION_DAYS`. `GET /v1/emails/:id` reads a row the calling key
  sent.
- **Sign-in** — Google through Basebox, limited to `MAILER_ALLOWED_EMAILS`. An
  empty list admits nobody. Sessions are verified with Basebox and cached by
  hash for five minutes.
- **JavaScript SDK** — `@moureau/mailer`, with `mailer.emails.send` and
  `mailer.emails.get`. Every call resolves to `{ data, error }` and never throws
  for a refused request.
- **Command line** — `keys list|create|rotate|delete`, `send`, `render` and
  `prune` run on the database without the server, and `serve` starts it.
- **`@mailer/core`** — everything the mailer does as modules a script can import
  without the server.
- **Dashboard and landing** — the dashboard under `/app`, the public pages at `/`
  and `/not-invited`, and the AI reference guide at `/llms.txt`.
- **Deployment** — a two-stage Dockerfile that runs as an unprivileged user, a
  compose file with a local inbox, and a Menina manifest.
