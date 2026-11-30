# history

The send log as callers read it, plus the daily clean-up. It lists one page of
emails, reads a single email while keeping one API key from seeing another
key's rows, and removes emails past their retention and sessions past their
expiry.

## Exports

- `DAY_SECONDS`, the number of seconds in a day.
- `listEmails`, one page of the send log, newest first.
- `getEmail`, one row of the log, optionally restricted to the sending key.
- `prune`, deletes emails past their retention and expired sessions.

## Example

```ts
import { getEmail, listEmails, prune } from "@mailer/core/mail/history";

const page = listEmails({ db, filter: { status: "failed" } });
const email = getEmail({ db, id: page.items[0]?.id ?? "", apiKeyId: key.id });
const removed = prune({ db, retentionDays: 90 });
// removed.emails and removed.sessions are the counts
```
