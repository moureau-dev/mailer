# Templates repository

Reads and writes the `templates` table. It stores templates as given, leaves id and time generation to the database and the clock, and turns a duplicate slug into a `SLUG_TAKEN` refusal.

Exports:

- `TemplatesRepository`: email templates, by id and by slug.

```ts
const templates = new TemplatesRepository(openDatabase("mailer.sqlite"));
const created = templates.create({ input, by: "user-1" });
const summary = templates.list();
```
