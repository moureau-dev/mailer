# db

The SQLite file and everything that reads or writes it. `Db` opens the file,
applies the migrations and hands out one repository per table. A repository is
the only code that queries its table; everything else goes through
`db.<repository>`.

- `db.ts` is `Db` and `openDatabase`. The file is opened in WAL mode with a busy
  timeout and foreign keys on.
- `migrations/` holds the `*.up.sql` files. Each is applied once, in filename
  order, in its own transaction, and recorded in the `_migrations` table. Set
  `MIGRATIONS_DIR` to read them from somewhere else.
- `schema.ts` is the Drizzle schema. The migrations stay the source of truth, and
  `schema.test.ts` fails when the two drift apart.
- `repositories/` holds `Repository`, the base class, and one folder per table:
  - `users/` - people who signed in, keyed on the Basebox user id
  - `sessions/` - sessions Basebox confirmed, kept by the hash of their id
  - `templates/` - email templates, by id and by slug
  - `apiKeys/` - API keys as stored: a name, a prefix and a hash
  - `emails/` - the send log
  - `images/` - the image gallery
- `testing.ts` gives tests a fresh database: `temporaryDb()` for a whole `Db`,
  `openTemporaryDatabase()` for the handles one repository is built from.

To change the database, add the next numbered `*.up.sql` file and mirror it in
`schema.ts`. Never edit a migration that has shipped.

```ts
import { Db } from "@mailer/core/platform/db";

const db = new Db("./data/mailer.sqlite");
const template = db.templates.getBySlug("welcome");
const page = db.emails.list({ status: "failed", pageSize: 10 });
db.close();
```
