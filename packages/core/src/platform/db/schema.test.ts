import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { is } from "drizzle-orm";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import { Db } from "./db.ts";
import { schema } from "./schema.ts";
import { temporaryDatabasePath } from "./testing.ts";

interface Column {
  name: string;
  type: string;
  notnull: number;
  pk: number;
}

describe("schema.ts matches the migrations", () => {
  const path = temporaryDatabasePath();
  new Db(path).close();
  const database = new Database(path, { readonly: true });

  const tables = Object.values(schema).filter((value) => is(value, SQLiteTable)) as SQLiteTable[];

  test("every table in the database is described, and nothing else is", () => {
    const real = (
      database
        .query(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite_%'",
        )
        .all() as { name: string }[]
    ).map((row) => row.name);
    expect(tables.map((table) => getTableConfig(table).name).sort()).toEqual(real.sort());
  });

  for (const table of tables) {
    const config = getTableConfig(table);

    test(`${config.name} has the same columns`, () => {
      const real = (database.query(`PRAGMA table_info(${config.name})`).all() as Column[]).map((column) => ({
        name: column.name,
        type: column.type,
        // A primary key can never hold null, though SQLite reports a lone one as nullable.
        required: column.notnull === 1 || column.pk > 0,
      }));
      const described = config.columns.map((column) => ({
        name: column.name,
        type: column.getSQLType().toUpperCase(),
        required: column.notNull || column.primary,
      }));
      expect(described).toEqual(real);
    });

    test(`${config.name} has the same named indexes`, () => {
      const real = (database.query(`PRAGMA index_list(${config.name})`).all() as { name: string }[])
        .map((row) => row.name)
        .filter((name) => name.startsWith("idx_"))
        .sort();
      expect(config.indexes.map((index) => index.config.name).sort()).toEqual(real);
    });
  }
});
