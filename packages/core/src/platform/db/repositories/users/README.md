# users

People who signed in through Basebox, keyed on the Basebox user id. An upsert
refreshes the email and name of a user already known, so the id is the only
stable key.

Exports:

- `UsersRepository` with `get(id)` and `upsert(user)`.

```ts
import { openTemporaryDatabase } from "@mailer/core/platform/db";
import { UsersRepository } from "@mailer/core/platform/db/repositories/users";

const users = new UsersRepository(openTemporaryDatabase());
const user = users.upsert({ id: "u1", email: " Ana@Example.com ", name: "Ana" });
// { id: "u1", email: "ana@example.com", name: "Ana", createdAt, updatedAt }
```
