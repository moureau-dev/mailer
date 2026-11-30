import { afterEach, describe, expect, test } from "bun:test";
import type { RepositoryDeps } from "../repository.ts";
import { openTemporaryDatabase } from "../../testing.ts";
import { UsersRepository } from "./users.ts";

type Handles = RepositoryDeps & { path: string; close: () => void };

const opened: Handles[] = [];
const open = () => {
  const handles = openTemporaryDatabase();
  opened.push(handles);
  return handles;
};

afterEach(() => {
  for (const handles of opened.splice(0)) handles.close();
});

describe("users", () => {
  test("getting an unknown id returns null", () => {
    const users = new UsersRepository(open());
    expect(users.get("nobody")).toBeNull();
  });

  test("upsert returns the row with the email lowercased and trimmed", () => {
    const users = new UsersRepository(open());
    const user = users.upsert({ id: "u1", email: "  Ana@Example.COM  ", name: "Ana" });
    expect(user).toEqual({
      id: "u1",
      email: "ana@example.com",
      name: "Ana",
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
    expect(user.createdAt).toBe(user.updatedAt);
  });

  test("upserting the same id twice keeps one row, its createdAt and the latest email and name", () => {
    const handles = open();
    const users = new UsersRepository(handles);
    users.upsert({ id: "u1", email: "ana@example.com", name: "Ana" });
    handles.db.query("UPDATE users SET created_at = 111 WHERE id = 'u1'").run();

    const user = users.upsert({ id: "u1", email: "ana.maria@example.com", name: "Ana Maria" });

    expect(handles.db.query("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
    expect(user).toMatchObject({
      id: "u1",
      email: "ana.maria@example.com",
      name: "Ana Maria",
      createdAt: 111,
    });
    expect(user.updatedAt).toBeGreaterThanOrEqual(111);
  });

  test("a missing name is stored as null", () => {
    const users = new UsersRepository(open());
    expect(users.upsert({ id: "u1", email: "ana@example.com" }).name).toBeNull();
  });
});
