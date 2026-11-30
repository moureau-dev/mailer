# @mailer/core

Everything the mailer does, without the server. Scripts, the server and the
command line all build on it, and it imports nothing else of ours, so a script
gets templates, keys and sending without starting a server.

## Layout

`src/` is grouped by what a module knows, and a group may only import the groups
`MAY_IMPORT` in `src/boundary.test.ts` allows.

| Group | Knows about | Modules |
| --- | --- | --- |
| `types/` | the shapes everything shares | `config`, `emails`, `errors`, `images`, `keys`, `templates`, `users`, `variables` |
| `platform/` | infrastructure with no knowledge of email | `auth`, `config`, `db`, `storage` |
| `rules/` | decisions with no IO | `addresses`, `images`, `limits`, `variables` |
| `mail/` | templates, keys and sending | `history`, `images`, `keys`, `render`, `send`, `smtp`, `templates` |

`types/` imports nothing. `platform/` and `rules/` import only `types/`, and
`mail/` imports `types/`, `platform/` and `rules/`. `rules/` also imports no
`node:` or `bun` module, so every rule is a plain function that is easy to test.
`src/boundary.test.ts` fails the build when either rule breaks.

Each module is a folder with `<name>.ts`, `<name>.test.ts`, `index.ts` and
`README.md`. Import a module by its path:

```ts
import { loadConfig } from "@mailer/core/platform/config";
import { Db } from "@mailer/core/platform/db";
import { createRenderer } from "@mailer/core/mail/render";
import { createTransport } from "@mailer/core/mail/smtp";
import { send } from "@mailer/core/mail/send";

const config = loadConfig({ needs: ["from", "smtp"] });
if (config.from === null || config.smtp === null) {
  throw new Error("the from and smtp sections are required to send");
}

const db = new Db(config.databasePath);
const renderer = createRenderer();
const transport = createTransport(config.smtp);

const email = await send({
  deps: { db, renderer, transport, from: config.from },
  message: { to: "ada@example.com", template: "welcome", variables: { name: "Ada" } },
  sender: { kind: "cli" },
});

console.log(email.id);

transport.close();
renderer.close();
db.close();
```

Run a script from the repository root with `bun run my-script.ts`.
`platform/config/env.d.ts` lists every environment variable the mailer reads.

## From a template to an inbox

`send` in `mail/send` is the one function every email goes through. It first
checks the message: `rules/addresses` turns the recipients into bare, lowercased,
deduplicated lists, checks that the From address uses an allowed domain, and
refuses a subject that could start a new header line. For a template it reads the
row through `db.templates`, and `rules/variables` checks the values against the
declared variables and fills `{{name}}` placeholders in the subject.
`rules/limits` counts an API key's sends and refuses one over its window.

Then `mail/render` renders the template's source in a worker thread into HTML and
plain text, and `mail/smtp` hands the message to the relay. The row goes into the
log through `db.emails`, with status `sent` or, when the relay rejects the
message, `failed`. `mail/history` lists and reads that log, and prunes it.

## Storage

`platform/db` opens the SQLite file, applies the migrations and hands out
`db.users`, `db.sessions`, `db.templates`, `db.apiKeys` and `db.emails`. A
repository is the only code that queries its table; everything else goes through
`db.<repository>`.

## Tests

```sh
bun test packages/core
```
