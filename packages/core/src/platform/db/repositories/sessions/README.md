# sessions

Sessions Basebox confirmed, kept by the SHA-256 of their id so the id itself is
never stored. Expiry is left to the caller to judge, except when pruning old
rows.

Exports:

- `SessionsRepository` with `get(tokenHash)`, `put(session)`, `delete(tokenHash)`
  and `prune(now?)`.

```ts
import { openTemporaryDatabase } from "@mailer/core/platform/db";
import { SessionsRepository } from "@mailer/core/platform/db/repositories/sessions";

const sessions = new SessionsRepository(openTemporaryDatabase());
sessions.put({ tokenHash: "h1", userId: "u1", checkedAt: 1_000, expiresAt: 2_000 });
sessions.prune(1_500); // 0, the session still has time left
```
