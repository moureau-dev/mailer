import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Db, openDatabase } from "./db.ts";
import type { RepositoryDeps } from "./repositories";

/** A path for a database file in a fresh temporary folder. */
export function temporaryDatabasePath(): string {
  return join(mkdtempSync(join(tmpdir(), "mailer-db-")), "mailer.sqlite");
}

/**
 * A fresh database with every migration applied, for tests. A repository is
 * built straight from it: `new TemplatesRepository(openTemporaryDatabase())`.
 */
export function openTemporaryDatabase(): RepositoryDeps & { path: string; close: () => void } {
  const path = temporaryDatabasePath();
  const handles = openDatabase(path);
  return { ...handles, path, close: () => handles.db.close() };
}

/** A fresh `Db` on a temporary file, with every migration applied and every repository ready. */
export function temporaryDb(): Db {
  return new Db(temporaryDatabasePath());
}
