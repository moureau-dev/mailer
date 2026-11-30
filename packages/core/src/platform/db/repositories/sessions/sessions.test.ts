import { afterEach, describe, expect, test } from "bun:test";
import type { Session } from "../../../../types";
import { openTemporaryDatabase } from "../../testing.ts";
import type { RepositoryDeps } from "../repository.ts";
import { UsersRepository } from "../users/users.ts";
import { SessionsRepository } from "./sessions.ts";

type Handles = RepositoryDeps & { path: string; close: () => void };

const opened: Handles[] = [];
const open = () => {
  const handles = openTemporaryDatabase();
  opened.push(handles);
  return handles;
};

const addUser = (handles: Handles, id: string) =>
  new UsersRepository(handles).upsert({ id, email: `${id}@example.com` });

const session = (overrides: Partial<Session> = {}): Session => ({
  tokenHash: "h1",
  userId: "u1",
  checkedAt: 1_000,
  expiresAt: 2_000,
  ...overrides,
});

afterEach(() => {
  for (const handles of opened.splice(0)) handles.close();
});

describe("sessions", () => {
  test("put then get returns the same four fields", () => {
    const handles = open();
    addUser(handles, "u1");
    const sessions = new SessionsRepository(handles);
    const stored = session();

    sessions.put(stored);

    expect(sessions.get("h1")).toEqual(stored);
  });

  test("put with the same hash replaces the user id and both times", () => {
    const handles = open();
    addUser(handles, "u1");
    addUser(handles, "u2");
    const sessions = new SessionsRepository(handles);
    sessions.put(session());

    sessions.put(session({ userId: "u2", checkedAt: 3_000, expiresAt: 4_000 }));

    expect(sessions.get("h1")).toEqual(session({ userId: "u2", checkedAt: 3_000, expiresAt: 4_000 }));
    expect(handles.db.query("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 1 });
  });

  test("delete removes the session and deleting an unknown hash leaves the others alone", () => {
    const handles = open();
    addUser(handles, "u1");
    const sessions = new SessionsRepository(handles);
    sessions.put(session());

    sessions.delete("unknown");
    expect(sessions.get("h1")).toEqual(session());

    sessions.delete("h1");
    expect(sessions.get("h1")).toBeNull();
  });

  test("prune removes the sessions expiring at or before now, keeps later ones and returns the count", () => {
    const handles = open();
    addUser(handles, "u1");
    const sessions = new SessionsRepository(handles);
    sessions.put(session({ tokenHash: "past", expiresAt: 999 }));
    sessions.put(session({ tokenHash: "edge", expiresAt: 1_000 }));
    sessions.put(session({ tokenHash: "future", expiresAt: 1_001 }));

    expect(sessions.prune(1_000)).toBe(2);

    expect(sessions.get("past")).toBeNull();
    expect(sessions.get("edge")).toBeNull();
    expect(sessions.get("future")).toEqual(session({ tokenHash: "future", expiresAt: 1_001 }));
  });

  test("putting a session for an unknown user throws", () => {
    const sessions = new SessionsRepository(open());
    expect(() => sessions.put(session({ userId: "ghost" }))).toThrow();
  });
});
