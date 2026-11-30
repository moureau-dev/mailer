import { asc, desc, eq } from "drizzle-orm";
import type { ApiKeyRecord } from "../../../../types";
import { apiKeys } from "../../schema.ts";
import { Repository } from "../repository.ts";

/** API keys as stored: a name, a visible prefix and the hash of the secret. */
export class ApiKeysRepository extends Repository {
  /** Stores a new key and returns it. */
  create({ name, prefix, hash, by }: { name: string; prefix: string; hash: string; by: string }): ApiKeyRecord {
    const created = this.orm
      .insert(apiKeys)
      .values({
        name,
        prefix,
        hash,
        createdBy: by,
        createdAt: this.now(),
        rotatedAt: null,
        lastUsedAt: null,
      })
      .returning()
      .get();
    if (created === undefined) {
      throw new Error("the database did not return the created key");
    }
    return created;
  }

  /** The key with this id, or null. */
  get(id: string): ApiKeyRecord | null {
    return this.orm.select().from(apiKeys).where(eq(apiKeys.id, id)).get() ?? null;
  }

  /** The key whose secret hashes to this, or null. */
  getByHash(hash: string): ApiKeyRecord | null {
    return this.orm.select().from(apiKeys).where(eq(apiKeys.hash, hash)).get() ?? null;
  }

  /** Every key, newest first. */
  list(): ApiKeyRecord[] {
    return this.orm
      .select()
      .from(apiKeys)
      .orderBy(desc(apiKeys.createdAt), asc(apiKeys.name))
      .all();
  }

  /** Gives a key a new prefix and hash, and returns it. Null when there is no such id. */
  rotate({ id, prefix, hash }: { id: string; prefix: string; hash: string }): ApiKeyRecord | null {
    return (
      this.orm
        .update(apiKeys)
        .set({ prefix, hash, rotatedAt: this.now() })
        .where(eq(apiKeys.id, id))
        .returning()
        .get() ?? null
    );
  }

  /** Records that a key was just used. */
  touch({ id, at }: { id: string; at?: number }): void {
    this.orm
      .update(apiKeys)
      .set({ lastUsedAt: at ?? this.now() })
      .where(eq(apiKeys.id, id))
      .run();
  }

  /** Deletes a key. False when there was no such id. */
  delete(id: string): boolean {
    const deleted = this.orm.delete(apiKeys).where(eq(apiKeys.id, id)).returning({ id: apiKeys.id }).get();
    return deleted !== undefined;
  }
}
