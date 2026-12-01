# mailer

Self-hosted transactional email. Write templates with React Email, create API keys, and send through an SMTP relay you already run.

It is the shape of a hosted email API, on your own machine: a dashboard to write and preview templates, an API and a JavaScript SDK to send them, and a log of what went out. Sign-in is Google through [Basebox](https://basebox.moureau.dev), limited to a list of emails you choose.

- **Templates** are React Email components written in the dashboard, with declared variables, a live preview, and the HTML, plain text and React source one click away.
- **Images** are uploaded once to a gallery everyone invited shares, and inserted into a template as an `<Img>` tag from the editor. The files live on Basebox's CDN.
- **Fonts** from Google Fonts are added to a template from the editor as React Email `<Font>` tags in its head. The files stay on Google's CDN.
- **API keys** are created, rotated and deleted in the dashboard. Only a hash is stored.
- **Sending** goes through your relay: by template with variables, or with raw HTML or text.
- **The send log** shows every email the instance handed to the relay.
- **Scripts and a command line** do all of it without the server.

## Run it in five minutes

You need Docker, and a Basebox project for sign-in.

```bash
cp .env.example .env
```

Edit `.env`: set `BB_ANON_KEY` to your Basebox project's public key, `MAILER_ALLOWED_EMAILS` to your Google address, and `MAILER_FROM_DOMAINS` and `MAILER_DEFAULT_FROM` to a domain you send from. Then:

```bash
docker compose up --build -d
```

- The dashboard is at http://127.0.0.1:8787.
- Everything it sends lands in a local inbox at http://127.0.0.1:8025, never at a real relay.

To send for real, point `SMTP_HOST` at your relay and run the image without the compose file's mail catcher.

Without Docker:

```bash
bun install
bun run ui      # builds the dashboard and the landing
bun run serve
```

## Send your first email

1. Open the dashboard, sign in, and create a template. A new one starts from a working example with one variable, `name`.
2. Under **API keys**, create a key and copy it. It is shown once.
3. Send:

```ts
import { Mailer } from "@moureau/mailer";

const mailer = new Mailer({
  apiKey: process.env.MAILER_API_KEY!,
  baseUrl: "http://127.0.0.1:8787",
});

const { data, error } = await mailer.emails.send({
  to: "person@example.com",
  template: "welcome",
  variables: { name: "Ada" },
});

if (error) console.error(error.code, error.message);
else console.log("sent", data.id);
```

Or with nothing but `curl`:

```bash
curl http://127.0.0.1:8787/v1/emails \
  -H "Authorization: Bearer $MAILER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"to":"person@example.com","template":"welcome","variables":{"name":"Ada"}}'
```

The SDK's own page is [`packages/sdk-js/README.md`](packages/sdk-js/README.md). The whole public API, written for an AI assistant to read, is [`llms.txt`](llms.txt), which every instance also serves at `/llms.txt`.

## Templates and variables

A template is one TSX module whose default export is a component. Its props are the template's variables.

```tsx
import { Body, Container, Heading, Html, Text } from "react-email";

export default function ExportComplete({ name, archive }: { name: string; archive: string }) {
  return (
    <Html>
      <Body>
        <Container>
          <Heading>Your export is complete</Heading>
          <Text>Hello {name}, your archive is at {archive}.</Text>
        </Container>
      </Body>
    </Html>
  );
}
```

- Each variable has a name, a type (`string`, `number`, `boolean`, or `json` for lists and objects), whether it is required, and a sample value that feeds the preview.
- The subject may use `{{name}}` placeholders.
- A template is saved only if it renders with its sample values, so a typo cannot break a live send.
- A send that leaves out a required variable, passes one that is not declared, or passes the wrong type is refused with a code that names the variable.

## Configuration

Everything is an environment variable. `.env.example` lists them all with a comment each.

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | Listen address |
| `PORT` | `8787` | Listen port |
| `PUBLIC_URL` | none | The instance's own address |
| `DATABASE_PATH` | `./data/mailer.sqlite` | The SQLite file |
| `MIGRATIONS_DIR` | shipped with the code | A folder of `*.up.sql` files, when packaged elsewhere |
| `BB_ANON_KEY` | none, required | Basebox project key (`bb_anon_...`), public by design |
| `BASEBOX_URL` | Basebox's own | Another Basebox environment |
| `MAILER_ALLOWED_EMAILS` | none | Comma-separated emails that may sign in. **Unset or empty means nobody** |
| `MAILER_FROM_DOMAINS` | none, required | Comma-separated domains a From address may use |
| `MAILER_DEFAULT_FROM` | none, required | From address when a send and its template name none |
| `SMTP_HOST` | none, required | The relay |
| `SMTP_PORT` | `587` | The relay's port |
| `SMTP_IGNORE_TLS` | `false` | Skip STARTTLS, for a relay on a trusted network |
| `SMTP_USER`, `SMTP_PASS` | none | For a relay that asks for a login |
| `MAILER_RATE_LIMIT_PER_MINUTE` | `60` | Sends per API key per minute |
| `MAILER_LOG_RETENTION_DAYS` | `90` | Age at which rows of the send log are deleted |

The server refuses to start when a required variable is missing, and says which.

## The command line

Everything but `serve` runs without the server, straight on the database.

```bash
bun run mailer keys create ci            # prints the new key, once
bun run mailer keys list
bun run mailer keys rotate <id>
bun run mailer keys delete <id>
bun run mailer send --to person@example.com --template welcome --var name=Ada
bun run mailer render --template welcome --var name=Ada [--text]
bun run mailer prune                     # deletes log rows past their retention
bun run serve
```

`keys create` is how a fresh instance gets its first key without a browser:

```bash
docker compose exec mailer bun run packages/server/src/index.ts keys create ci
```

## Scripts

`packages/core` is everything the mailer does, without the server. A script imports what it needs:

```ts
import { loadConfig } from "@mailer/core/platform/config";
import { Db } from "@mailer/core/platform/db";
import { listTemplates } from "@mailer/core/mail/templates";

const db = new Db(loadConfig().databasePath);
for (const template of listTemplates({ db })) console.log(template.slug, template.name);
db.close();
```

Run it from the repository root with `bun run my-script.ts`. [`packages/core/README.md`](packages/core/README.md) has a script that sends.

## Deploying with Menina

`.menina.yml` describes the reference instance: one app, a 100Mi volume for the SQLite file, and the relay reached inside the cluster. To run your own, change its `DOMAIN`, its `MAILER_*` values and its `SMTP_HOST`, then:

```bash
menina validate
printf '%s' "$BB_ANON_KEY" | menina secret set BB_ANON_KEY --host <host> --project mailer --environment production
printf '%s' "$EMAILS" | menina secret set MAILER_ALLOWED_EMAILS --host <host> --project mailer --environment production
menina apply --host <host> --diff
menina apply --host <host> --from-plan <plan-id>
menina build --push --filter mailer
```

The image is a plain container, so anything that runs one works: give it the environment above and a volume at `/data`. It runs as an unprivileged user and listens on `8787`. One replica only, since SQLite lives on one volume.

## Security model

- **Closed by default.** No allowlist means nobody signs in. No From domains means the server does not start.
- **The allowlist is a list of operators.** A template is code, and whoever may write one can run code in the container: read the database, reach the relay, and reach whatever the container can reach on the network. The render worker bounds a template that hangs; it is not a sandbox. Only invite people you would give a shell to.
- **Sign-in trusts the email Basebox reports.** The dashboard offers Google only. The server sees a Basebox session, not the provider behind it, so enable only providers that hand back a verified address on your Basebox project.
- **API keys** are stored as a SHA-256 hash, shown once, rotated in place, limited to a number of sends a minute, and capped at 50 recipients a send. A leaked key can send as your allowed domains until you rotate it.
- **A send is "accepted by the relay".** Delivery, bounces and complaints are your relay's to report.
- **Message bodies are not stored.** The log keeps who, what subject, which template and whether the relay took it.

## Layout

```
packages/
  core/      everything the mailer does, without the server
    src/
      types/     the shapes everything shares, and the error codes
      platform/  config, the SQLite database and its repositories, sign-in
      rules/     addresses, variables and the rate limit, with no IO
      mail/      keys, templates, the render worker, SMTP, the send pipeline, the log
  server/    the HTTP server and the command line
  sdk-js/    @moureau/mailer, the JavaScript SDK
  client/    the dashboard, a single page application under /app
  landing/   the public pages, rendered to static HTML at build time
```

Each package has its own README, and so does every group and module under `packages/core/src`.

## Development

```bash
bun install
bun test             # everything
bun run typecheck    # the workspace, then the client's own config
bun run ui           # build the client and the landing
bun run dev          # the server, restarting on change
```

`docker compose up -d mailpit` gives you the local inbox on its own, with `SMTP_HOST=localhost` and `SMTP_PORT=1025` in `.env`.

Conventions for contributors, human or not, are in [`AGENTS.md`](AGENTS.md). Changes are recorded in [`CHANGELOG.md`](CHANGELOG.md).

## License

[Apache 2.0](LICENSE).
