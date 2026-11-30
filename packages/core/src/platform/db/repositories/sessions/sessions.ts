import { eq, lte, sql } from "drizzle-orm";
import type { Session } from "../../../../types";
import { sessions } from "../../schema.ts";
import { Repository } from "../repository.ts";

/** Sessions Basebox confirmed, kept by the hash of their id. */
export class SessionsRepository extends Repository {
  /** The session with this hash, or null. Expiry is the caller's to judge. */
  get(tokenHash: string): Session | null {
    return this.orm.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).get() ?? null;
  }

  /** Stores the session, replacing one with the same hash. */
  put(session: Session): void {
    this.orm
      .insert(sessions)
      .values(session)
      .onConflictDoUpdate({
        target: sessions.tokenHash,
        set: {
          userId: sql`excluded.user_id`,
          checkedAt: sql`excluded.checked_at`,
          expiresAt: sql`excluded.expires_at`,
        },
      })
      .run();
  }

  /** Forgets the session with this hash. */
  delete(tokenHash: string): void {
    this.orm.delete(sessions).where(eq(sessions.tokenHash, tokenHash)).run();
  }

  /** Deletes every session whose `expiresAt` is at or before `now`, and returns how many. */
  prune(now: number = this.now()): number {
    return this.orm
      .delete(sessions)
      .where(lte(sessions.expiresAt, now))
      .returning({ tokenHash: sessions.tokenHash })
      .all().length;
  }
}
