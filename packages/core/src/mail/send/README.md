# send

The one function every email goes through, whether it comes from an API key, a
signed-in person's test send, or the command line. `send` checks the content,
recipients, template, From and subject, applies the key's rate limit, renders a
template, hands the message to the relay, and writes the row in the send log.

- Nothing reaches the renderer, the transport or the log until every check has
  passed.
- When the relay rejects a message, the log gets a `failed` row and the refusal
  carries its id.
- Only sends from an API key are rate limited.

## Exports

- `send` - sends one message and returns its row in the log.
- `SendDeps` - what a send needs: the database, the renderer, the transport, the
  From settings and an optional rate limiter.
- `MAX_SUBJECT_LENGTH` - the longest subject a send may have, 255 characters.
- `sendTest` - sends a template as the editor holds it, saved or not, to one
  address. It is checked and rendered the way the preview is, and its subject
  starts with `TEST_SUBJECT_PREFIX`, `[TEST] `.
- `TemplateDraft` - what a test send is made from: the source, the subject, the
  variables and an optional From address.

## Example

```ts
import { send } from "@mailer/core/mail/send";

const email = await send({
  deps: { db, renderer, transport, from, limiter },
  message: { to: "ada@example.com", template: "welcome", variables: { name: "Ada" } },
  sender: { kind: "key", keyId: key.id, keyName: key.name },
});
```
