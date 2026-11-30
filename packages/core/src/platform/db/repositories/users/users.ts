import { eq, sql } from "drizzle-orm";
import type { User, VerifiedUser } from "../../../../types";
import { users } from "../../schema.ts";
import { Repository } from "../repository.ts";

/** People who signed in through Basebox, keyed on the Basebox user id. */
export class UsersRepository extends Repository {
  /** The user with this id, or null. */
  get(id: string): User | null {
    return this.orm.select().from(users).where(eq(users.id, id)).get() ?? null;
  }

  /** Inserts the user, or refreshes the email and name of one already known, and returns the row. */
  upsert(user: VerifiedUser): User {
    const now = this.now();
    const row = this.orm
      .insert(users)
      .values({
        id: user.id,
        email: user.email.trim().toLowerCase(),
        name: user.name ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.id,
        set: {
          email: sql`excluded.email`,
          name: sql`excluded.name`,
          updatedAt: sql`excluded.updated_at`,
        },
      })
      .returning()
      .get();
    if (!row) throw new Error("the users upsert returned no row");
    return row;
  }
}
