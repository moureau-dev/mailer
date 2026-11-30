# Mailer - AI Development Guide

## Critical rules

- **Do NOT commit or push any changes without explicit user consent.**
- **`PLAN.md` and `.work/` are never tracked.** Do not add them to a commit.

## JSDoc style

Keep doc comments clean, concise, plain English. No em dashes, no developer
anecdotes, no bug explanations. Describe what it is, not how it got that way.

## Documentation

After any significant change, check whether these files need updating:

- `README.md` - what the product does, how to run it, the environment variables
- `packages/*/README.md` - what each package holds
- `packages/core/src/**/README.md` - one per group, per module and per repository
- `CHANGELOG.md` - add to the `[Unreleased]` section under Added/Fixed/Changed
- `llms.txt` - the AI reference guide: SDK setup, the public API, error codes
- `.env.example` - every variable `packages/core/src/platform/config/env.d.ts` declares

## Project

- Use `bun` instead of `node` or `npm`
- A function with more than one parameter takes one object of named parameters.
  The exceptions are handlers whose shape a library dictates.
- Errors that leave the server are `{ error, code }`, with the codes listed in
  `packages/core/src/types`.
- Timestamps are integer unix seconds. Ids are text.
- Run `bun test` for tests and `bun run typecheck` for the typecheck (the root
  project and the client's own)
- Run `bun run ui` to build the client and the landing
- Run `bun run serve` to start the server, and `bun run mailer <command>` for
  the command line
- Do not add a dependency without asking

## File structure

Each module lives in its own folder with these files:

- `<name>.ts` - implementation
- `<name>.test.ts` - co-located tests
- `index.ts` - barrel exports
- `README.md` - what the module is, what it exports, one example

```
packages/          bun workspaces
  core/            everything the mailer does, without the server; scripts build
                   on it and it imports nothing else of ours
    src/
      types/       the shapes everything shares, and the error codes
      platform/    infrastructure with no knowledge of email
        config/    the environment, parsed once
        db/        the SQLite file, migrations, the Drizzle schema, repositories
        auth/      Basebox sessions, their cache, and the allowlist
        storage/   the gallery's files on Basebox's CDN
      rules/       decisions with no IO
        addresses/ parsing, the From domain check, the recipient cap
        variables/ declared variables, value checks, subject interpolation
        limits/    the rate limit window
        images/    which files the gallery takes, filenames, alt text
      mail/        templates, keys and sending
        keys/      generate, hash, create, rotate, delete, verify
        templates/ create, update, delete, find
        render/    the worker that turns a template into HTML and text
        smtp/      the nodemailer transport
        send/      the send pipeline
        history/   the send log and its pruning
        images/    the gallery: upload, list, alt text, delete
  server/          the HTTP server and the command line
    src/
      handlers/    public/, private/ and v1/, one module per area
      middlewares/ who the caller is, the sign-in check, API keys
      services/    site (the landing's and the client's files)
      cli/         the commands
      app.ts       the Elysia app and its `App` type
      api.ts       the types the client and the SDK import, and nothing else
      server.ts    Bun.serve and startup
      index.ts     the CLI entry
  sdk-js/          @moureau/mailer, the JavaScript SDK published to npm
  client/          the dashboard behind sign-in, a single page application under /app
  landing/         the public pages (/ and /not-invited), rendered with React to
                   static HTML at build time
```

A module gets its own folder when it has a co-located test. A group folder
(`platform/`, `rules/`, `mail/`) holds modules and has no code of its own.

Dependencies point one way: `server` may import `core`, and `core` imports
nothing of ours. `client`, `landing` and `sdk-js` import nothing of ours at
runtime; the one exception is `import type` from `@mailer/api`
(`packages/server/src/api.ts`), which is erased at build time.

Inside core a group may import only the groups `MAY_IMPORT` in
`packages/core/src/boundary.test.ts` lists: `types` imports none, `platform`
imports `types`, `rules` imports `types`, and `mail` imports all three. `rules`
does no IO: it imports no `node:` or `bun` module. The same test file fails the
build for each of these.

A repository is the only code that queries its table. Everything else goes
through `db.<repository>`.

## Commit messages

Use lowercase, imperative mood, colon prefix for scoping. No period at end.

```
Add template listing and deletion
Fix a rotated key still verifying
Update the server README after moving the command line
```

## Release

🚨 **Never do this without explicit user consent.**

1. Update the version in `packages/sdk-js/package.json` and move changes from
   `[Unreleased]` to the new version section in `CHANGELOG.md`
2. Commit the version bump: `git commit -m "Release v<VERSION>"`
3. Push: `git push origin main`
4. Verify the release: run `bun test` and `bun run build:sdk`, then `npm pack` in
   `packages/sdk-js` to confirm what the tarball will contain. Delete the
   generated `.tgz` afterwards.
5. Create a GitHub release with `gh`:
   `gh release create v<VERSION> --title "v<VERSION>" --notes "<changelog content for that version>"`
6. Watch the triggered run until it completes: list it with
   `gh run list --workflow publish.yml --limit 1`, then poll it with
   `gh run watch <run-id> --exit-status` (exits non-zero if the run failed).
7. Deploy the server: `menina validate`, `menina apply --host <host> --diff`,
   `menina apply --host <host> --from-plan <plan-id>`, then
   `menina build --push --filter mailer`.

Publishing the GitHub release triggers `.github/workflows/publish.yml`, which
checks out the tag, builds, runs the tests, and publishes `packages/sdk-js` to
npm. There is no separate npm step.
