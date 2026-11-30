# emails

The send log over the `emails` table. It writes a row for every send attempt, reads the log one page at a time, and deletes rows past the retention window.

- `EmailsRepository` writes, reads and prunes the log.
- `DEFAULT_PAGE_SIZE` is the page size a listing uses when it names none.
- `MAX_PAGE_SIZE` is the largest page a listing may ask for.

```ts
import { EmailsRepository } from "@mailer/core/platform/db";

const emails = new EmailsRepository(handles);
emails.insert({ email: { ... }, at: 1_700_000_000 });
const page = emails.list({ page: 1, status: "failed" });
```
