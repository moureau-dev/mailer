import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import {
  ApiKeysRepository,
  EmailsRepository,
  ImagesRepository,
  SessionsRepository,
  TemplatesRepository,
  UsersRepository,
  type RepositoryDeps,
} from "./repositories";
import { schema } from "./schema.ts";

/** The folder of `*.up.sql` migrations, overridable for a packaged deploy. */
const DEFAULT_MIGRATIONS_DIR = join(import.meta.dir, "migrations");

function migrationsDir(): string {
  return process.env.MIGRATIONS_DIR || DEFAULT_MIGRATIONS_DIR;
}

/**
 * Applies the `*.up.sql` files in order, once each, tracked in `_migrations`.
 * Each file runs in a transaction, so a failed migration leaves nothing behind.
 */
function runMigrations(db: Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL UNIQUE,
      executed_at INTEGER NOT NULL DEFAULT (unixepoch())
    )
  `);
  const applied = new Set(
    (db.query("SELECT filename FROM _migrations").all() as { filename: string }[]).map((row) => row.filename),
  );
  const dir = migrationsDir();
  if (!existsSync(dir)) {
    throw new Error(`migrations directory does not exist: ${dir}`);
  }
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".up.sql"))
    .sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(join(dir, file), "utf8");
    db.transaction(() => {
      db.exec(sql);
      db.query("INSERT INTO _migrations (filename) VALUES (?)").run(file);
    })();
  }
}

/**
 * Opens the SQLite file, creating its folder when missing, applies the
 * migrations, and returns what repositories are built from.
 */
export function openDatabase(path: string): RepositoryDeps {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  // Set first, so even switching to WAL waits for another process that has the
  // file open: a new container starts while the old one is still shutting down.
  db.exec("PRAGMA busy_timeout = 15000;");
  db.exec("PRAGMA journal_mode = WAL;");
  // In WAL mode NORMAL is still safe against corruption and saves a disk sync
  // on every commit.
  db.exec("PRAGMA synchronous = NORMAL;");
  // Off by default in SQLite; the send log relies on it to outlive a deleted key.
  db.exec("PRAGMA foreign_keys = ON;");
  runMigrations(db);
  return { db, orm: drizzle(db, { schema }) };
}

/**
 * The open database. It applies the migrations and hands out one repository per
 * table.
 */
export class Db {
  private readonly handles: RepositoryDeps;
  readonly users: UsersRepository;
  readonly sessions: SessionsRepository;
  readonly templates: TemplatesRepository;
  readonly apiKeys: ApiKeysRepository;
  readonly emails: EmailsRepository;
  readonly images: ImagesRepository;

  constructor(path: string) {
    this.handles = openDatabase(path);
    this.users = new UsersRepository(this.handles);
    this.sessions = new SessionsRepository(this.handles);
    this.templates = new TemplatesRepository(this.handles);
    this.apiKeys = new ApiKeysRepository(this.handles);
    this.emails = new EmailsRepository(this.handles);
    this.images = new ImagesRepository(this.handles);
  }

  close(): void {
    this.handles.db.close();
  }
}
