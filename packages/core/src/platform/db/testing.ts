import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Db, openDatabase } from "./db.ts";
import type { RepositoryDeps } from "./repositories";

const folders: string[] = [];
let removesAtExit = false;

/**
 * Removes the folder of every temporary database made so far. A script gets
 * this when it ends. `bun test` does not announce its end to the process, so
 * `testing.preload.ts` calls it after each test file instead.
 */
export function removeTemporaryDatabases(): void {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
}

/** A path for a database file in a fresh temporary folder, removed when the process ends. */
export function temporaryDatabasePath(): string {
  if (!removesAtExit) {
    removesAtExit = true;
    process.on("exit", removeTemporaryDatabases);
  }
  const folder = mkdtempSync(join(tmpdir(), "mailer-db-"));
  folders.push(folder);
  return join(folder, "mailer.sqlite");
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
