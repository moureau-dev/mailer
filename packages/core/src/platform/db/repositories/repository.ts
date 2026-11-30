import type { Database } from "bun:sqlite";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import type { schema } from "../schema.ts";

/** The typed query builder over the open database. */
export type Orm = BunSQLiteDatabase<typeof schema>;

/** What a repository is built from: the open database and the query builder over it. */
export interface RepositoryDeps {
  db: Database;
  orm: Orm;
}

/**
 * What every repository shares: the open database, the query builder over it, and
 * a clock. A repository that needs another one takes it in its own constructor,
 * so the order they are built in is explicit.
 */
export abstract class Repository {
  protected readonly db: Database;
  protected readonly orm: Orm;

  constructor({ db, orm }: RepositoryDeps) {
    this.db = db;
    this.orm = orm;
  }

  /** The current time in unix seconds, as every table stores it. */
  protected now(): number {
    return Math.floor(Date.now() / 1000);
  }
}
