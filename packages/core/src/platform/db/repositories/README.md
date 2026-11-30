# repositories

One class per table, each the only code that queries its table. `Db` builds
them all over one connection and hands them out as `db.users`, `db.sessions`,
`db.templates`, `db.apiKeys` and `db.emails`.

- `repository.ts` is `Repository`, the base class: the open database, the
  Drizzle query builder over it, and `now()`, the clock every table's unix
  seconds come from. `RepositoryDeps` is what a repository is built from.
- `users/` - people who signed in, keyed on the Basebox user id
- `sessions/` - sessions Basebox confirmed, kept by the hash of their id
- `templates/` - email templates, by id and by slug
- `apiKeys/` - API keys as stored: a name, a prefix and a hash
- `emails/` - the send log
- `images/` - the image gallery

A repository stores and reads; it checks nothing about what it is given beyond
what the table enforces. The rules live in `rules/` and `mail/`.

To add one: write the migration, mirror it in `schema.ts`, add a folder here
with `<name>.ts`, `<name>.test.ts`, `index.ts` and `README.md`, export it from
`index.ts`, and register it on `Db`.

```ts
import { openTemporaryDatabase, TemplatesRepository } from "@mailer/core/platform/db";

const templates = new TemplatesRepository(openTemporaryDatabase());
templates.getBySlug("welcome");
```
