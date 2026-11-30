import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { Db, openDatabase } from "./db.ts";
import { openTemporaryDatabase, temporaryDatabasePath } from "./testing.ts";

const applied = (path: string): string[] => {
  const raw = new Database(path, { readonly: true });
  const rows = raw.query("SELECT filename FROM _migrations ORDER BY id").all() as { filename: string }[];
  raw.close();
  return rows.map((row) => row.filename);
};

const scratch: string[] = [];

/** A fresh folder for one test, removed when this file is done. */
function scratchFolder(prefix: string): string {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  scratch.push(folder);
  return folder;
}

afterAll(() => {
  for (const folder of scratch) rmSync(folder, { recursive: true, force: true });
});

describe("temporary databases", () => {
  test("their folders are removed when the process that made them ends", async () => {
    const script = `
      import { openTemporaryDatabase } from ${JSON.stringify(join(import.meta.dir, "testing.ts"))};
      const first = openTemporaryDatabase();
      const second = openTemporaryDatabase();
      first.db.run("CREATE TABLE written (id INTEGER)");
      console.log(JSON.stringify([first.path, second.path]));
    `;
    const child = Bun.spawn(["bun", "-e", script], { stdout: "pipe", stderr: "pipe" });
    const output = await new Response(child.stdout).text();
    expect(await child.exited).toBe(0);

    const paths: unknown = JSON.parse(output.trim().split("\n").at(-1) ?? "[]");
    if (!Array.isArray(paths) || paths.length !== 2) throw new Error(`unexpected output: ${output}`);
    for (const path of paths) {
      expect(typeof path).toBe("string");
      expect(existsSync(dirname(String(path)))).toBe(false);
    }
  });
});

describe("opening the database", () => {
  afterEach(() => {
    delete process.env.MIGRATIONS_DIR;
  });

  test("creates the folder and applies the shipped migrations", () => {
    const path = join(scratchFolder("mailer-open-"), "nested", "deeper", "mailer.sqlite");
    new Db(path).close();
    expect(applied(path)).toEqual(["001_initial.up.sql", "002_images.up.sql"]);
  });

  test("applies each migration once, however often the file is opened", () => {
    const path = temporaryDatabasePath();
    new Db(path).close();
    new Db(path).close();
    expect(applied(path)).toEqual(["001_initial.up.sql", "002_images.up.sql"]);
  });

  test("applies migrations in filename order and picks up new ones on the next start", () => {
    const dir = scratchFolder("mailer-migrations-");
    process.env.MIGRATIONS_DIR = dir;
    // Written out of order: the second one only works once the first has run.
    writeFileSync(join(dir, "002_add.up.sql"), "ALTER TABLE things ADD COLUMN note TEXT;");
    writeFileSync(join(dir, "001_first.up.sql"), "CREATE TABLE things (id TEXT PRIMARY KEY);");
    const path = temporaryDatabasePath();
    openDatabase(path).db.close();
    expect(applied(path)).toEqual(["001_first.up.sql", "002_add.up.sql"]);

    writeFileSync(join(dir, "003_more.up.sql"), "ALTER TABLE things ADD COLUMN more TEXT;");
    openDatabase(path).db.close();
    expect(applied(path)).toEqual(["001_first.up.sql", "002_add.up.sql", "003_more.up.sql"]);
  });

  test("a migration that fails leaves nothing behind and is not recorded", () => {
    const dir = scratchFolder("mailer-migrations-");
    process.env.MIGRATIONS_DIR = dir;
    writeFileSync(
      join(dir, "001_broken.up.sql"),
      "CREATE TABLE half (id TEXT PRIMARY KEY); INSERT INTO missing_table VALUES (1);",
    );
    const path = temporaryDatabasePath();
    expect(() => openDatabase(path)).toThrow();

    const raw = new Database(path, { readonly: true });
    const tables = raw.query("SELECT name FROM sqlite_master WHERE name = 'half'").all();
    raw.close();
    expect(tables).toEqual([]);
    expect(applied(path)).toEqual([]);
  });

  test("refuses a migrations folder that does not exist", () => {
    process.env.MIGRATIONS_DIR = join(tmpdir(), "mailer-no-such-folder");
    expect(() => openDatabase(temporaryDatabasePath())).toThrow("migrations directory does not exist");
  });

  test("ignores files that are not up migrations", () => {
    const dir = scratchFolder("mailer-migrations-");
    process.env.MIGRATIONS_DIR = dir;
    mkdirSync(join(dir, "notes"));
    writeFileSync(join(dir, "001_first.up.sql"), "CREATE TABLE things (id TEXT PRIMARY KEY);");
    writeFileSync(join(dir, "001_first.down.sql"), "DROP TABLE things;");
    writeFileSync(join(dir, "README.md"), "not sql");
    const path = temporaryDatabasePath();
    openDatabase(path).db.close();
    expect(applied(path)).toEqual(["001_first.up.sql"]);
  });
});

describe("the send log's link to a key", () => {
  test("deleting a key keeps its emails and clears their key id", () => {
    const { db, close } = openTemporaryDatabase();
    db.query("INSERT INTO api_keys (id, name, prefix, hash, created_by, created_at) VALUES ('k1', 'ci', 'mlr_abcd', 'h', 'a@example.com', 1)").run();
    db.query(
      `INSERT INTO emails (id, api_key_id, api_key_name, from_address, recipients, subject, status, created_at)
       VALUES ('e1', 'k1', 'ci', 'noreply@example.com', '{"to":[],"cc":[],"bcc":[]}', 'Hello', 'sent', 1)`,
    ).run();

    db.query("DELETE FROM api_keys WHERE id = 'k1'").run();

    expect(db.query("SELECT api_key_id, api_key_name FROM emails WHERE id = 'e1'").get()).toEqual({
      api_key_id: null,
      api_key_name: "ci",
    });
    close();
  });

  test("an email cannot name a key that does not exist", () => {
    const { db, close } = openTemporaryDatabase();
    expect(() =>
      db
        .query(
          `INSERT INTO emails (id, api_key_id, from_address, recipients, subject, status, created_at)
           VALUES ('e1', 'ghost', 'noreply@example.com', '{}', 'Hello', 'sent', 1)`,
        )
        .run(),
    ).toThrow();
    close();
  });

  test("a status outside sent and failed is refused", () => {
    const { db, close } = openTemporaryDatabase();
    expect(() =>
      db
        .query(
          `INSERT INTO emails (id, from_address, recipients, subject, status, created_at)
           VALUES ('e1', 'noreply@example.com', '{}', 'Hello', 'queued', 1)`,
        )
        .run(),
    ).toThrow();
    close();
  });
});

describe("the repositories on Db", () => {
  test("one database is shared by all of them", () => {
    const db = new Db(temporaryDatabasePath());
    const user = db.users.upsert({ id: "u1", email: "Ana@Example.com", name: "Ana" });
    db.sessions.put({ tokenHash: "h1", userId: user.id, checkedAt: 10, expiresAt: 20 });
    const key = db.apiKeys.create({ name: "ci", prefix: "mlr_abcd", hash: "hash", by: user.email });
    const template = db.templates.create({
      input: { slug: "welcome", name: "Welcome", subject: "Hi", source: "export default () => null;", variables: [] },
      by: user.email,
    });
    const email = db.emails.insert({
      email: {
        apiKeyId: key.id,
        apiKeyName: key.name,
        sentBy: null,
        templateSlug: template.slug,
        fromAddress: "noreply@example.com",
        recipients: { to: ["ana@example.com"], cc: [], bcc: [] },
        subject: "Hi",
        status: "sent",
        error: null,
        messageId: "m1",
      },
    });

    expect(db.sessions.get("h1")?.userId).toBe("u1");
    expect(db.templates.getBySlug("welcome")?.id).toBe(template.id);

    // The key's deletion reaches the log through the same connection.
    expect(db.apiKeys.delete(key.id)).toBe(true);
    expect(db.emails.get(email.id)).toMatchObject({ apiKeyId: null, apiKeyName: "ci" });
    db.close();
  });
});
