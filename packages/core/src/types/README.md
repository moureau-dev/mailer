# types

The shapes everything shares, and the error codes. It imports nothing, and every
other group may import it.

- `config.ts` is the parsed environment: `Config` and its sections.
- `emails.ts` is the send log (`Email`, `EmailFilter`, `Page`), one email to send
  (`SendMessage`), who is sending it (`Sender`) and the recipient cap.
- `errors.ts` is `MailerError`, the list of codes and the HTTP status of each.
- `keys.ts` is an API key as shown (`ApiKey`), as stored (`ApiKeyRecord`) and as
  issued with its secret (`IssuedApiKey`).
- `templates.ts` is a template (`Template`, `TemplateSummary`, `TemplateInput`)
  and what rendering one gives (`Rendered`).
- `users.ts` is a signed-in person (`User`), what Basebox reports (`VerifiedUser`)
  and a cached session (`Session`).
- `variables.ts` is a template variable and the values passed for them.

```ts
import { MailerError, type Template } from "@mailer/core/types";

throw new MailerError({ code: "TEMPLATE_NOT_FOUND", message: "no template named welcome" });
```
