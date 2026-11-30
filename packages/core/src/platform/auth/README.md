# auth

Sign-in for the dashboard. A browser sends a Basebox session id as a bearer
token; this module turns it into a `User`, caching what Basebox said for five
minutes, and says whether that user is on the allowlist.

Exports:

- `SESSION_TTL_SECONDS` - how long a validated session is trusted, 300 seconds.
- `VerifySession` - the type of the function that asks Basebox about a session.
- `hashSession(sessionId)` - the SHA-256 hex the cache is keyed on.
- `bearerToken(request)` - the Bearer token in a request, or null.
- `baseboxVerifier({ publicKey, baseUrl? })` - a `VerifySession` backed by Basebox.
- `Auth` - `resolve(sessionId)`, `userFromRequest(request)`, `isAllowed(user)` and
  `forget(request)`.

```ts
import { Db } from "@mailer/core/platform/db";
import { Auth, baseboxVerifier } from "@mailer/core/platform/auth";

const db = new Db("./data/mailer.sqlite");
const auth = new Auth({
  db,
  verify: baseboxVerifier({ publicKey: process.env.BB_ANON_KEY! }),
  allowedEmails: ["ana@example.com"],
});

const user = await auth.userFromRequest(request);
if (user && auth.isAllowed(user)) {
  // signed in and invited
}
```
