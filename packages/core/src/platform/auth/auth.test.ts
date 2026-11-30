import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { VerifiedUser } from "../../types";
import type { Db } from "../db";
import { temporaryDb } from "../db/testing.ts";
import {
  Auth,
  SESSION_TTL_SECONDS,
  baseboxVerifier,
  bearerToken,
  hashSession,
  type VerifySession,
} from "./auth.ts";

const opened: Db[] = [];
const openDb = (): Db => {
  const db = temporaryDb();
  opened.push(db);
  return db;
};

const closeAll = () => {
  for (const db of opened.splice(0)) db.close();
};

let time = 1_000;
const now = () => time;

const makeAuth = ({
  db,
  verify,
  allowedEmails = [],
  ttlSeconds,
}: {
  db: Db;
  verify: VerifySession;
  allowedEmails?: string[];
  ttlSeconds?: number;
}): Auth => new Auth({ db, verify, allowedEmails, ttlSeconds, now });

const user = (overrides: Partial<VerifiedUser> = {}): VerifiedUser => ({
  id: "u1",
  email: "ana@example.com",
  name: "Ana",
  ...overrides,
});

const request = (authorization?: string): Request =>
  new Request("http://localhost", { headers: authorization ? { authorization } : {} });

beforeEach(() => {
  time = 1_000;
});

afterEach(closeAll);

describe("hashSession", () => {
  test("is the SHA-256 hex of the id", () => {
    expect(hashSession("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  test("differs for different ids", () => {
    expect(hashSession("one")).not.toBe(hashSession("two"));
  });
});

describe("bearerToken", () => {
  test("reads a normal Bearer header", () => {
    expect(bearerToken(request("Bearer abc123"))).toBe("abc123");
  });

  test("accepts the scheme in any letter case", () => {
    expect(bearerToken(request("bEaReR abc123"))).toBe("abc123");
  });

  test("trims spaces around the token", () => {
    expect(bearerToken(request("Bearer    abc123   "))).toBe("abc123");
  });

  test("returns null without an Authorization header", () => {
    expect(bearerToken(request())).toBeNull();
  });

  test("returns null for a Basic header", () => {
    expect(bearerToken(request("Basic abc123"))).toBeNull();
  });

  test("returns null for Bearer with nothing after it", () => {
    expect(bearerToken(request("Bearer"))).toBeNull();
    expect(bearerToken(request("Bearer    "))).toBeNull();
  });
});

describe("Auth.resolve", () => {
  test("verifies once and caches the user and session under the hash", async () => {
    const db = openDb();
    let calls = 0;
    const verify: VerifySession = async () => {
      calls += 1;
      return user({ email: "  Ana@Example.COM  " });
    };

    const resolved = await makeAuth({ db, verify }).resolve("session-1");

    expect(calls).toBe(1);
    expect(resolved).toMatchObject({ id: "u1", email: "ana@example.com", name: "Ana" });
    const hash = hashSession("session-1");
    expect(db.sessions.get(hash)).toEqual({
      tokenHash: hash,
      userId: "u1",
      checkedAt: 1_000,
      expiresAt: 1_000 + SESSION_TTL_SECONDS,
    });
    expect(db.sessions.get("session-1")).toBeNull();
  });

  test("does not verify again inside the lifetime", async () => {
    const db = openDb();
    let calls = 0;
    const verify: VerifySession = async () => {
      calls += 1;
      return user();
    };
    const auth = makeAuth({ db, verify });

    await auth.resolve("session-1");
    time = 1_000 + SESSION_TTL_SECONDS - 1;
    const second = await auth.resolve("session-1");

    expect(calls).toBe(1);
    expect(second?.id).toBe("u1");
  });

  test("verifies again at exactly expiresAt and moves the times forward", async () => {
    const db = openDb();
    let calls = 0;
    const verify: VerifySession = async () => {
      calls += 1;
      return user();
    };
    const auth = makeAuth({ db, verify });

    await auth.resolve("session-1");
    time = 1_000 + SESSION_TTL_SECONDS;
    await auth.resolve("session-1");

    expect(calls).toBe(2);
    expect(db.sessions.get(hashSession("session-1"))?.checkedAt).toBe(time);
    expect(db.sessions.get(hashSession("session-1"))?.expiresAt).toBe(time + SESSION_TTL_SECONDS);
  });

  test("a rejected session resolves to null and leaves no row", async () => {
    const db = openDb();
    const verify: VerifySession = async () => null;
    const auth = makeAuth({ db, verify });

    expect(await auth.resolve("session-1")).toBeNull();
    expect(db.sessions.get(hashSession("session-1"))).toBeNull();
  });

  test("a cached session rejected after expiry has its row deleted", async () => {
    const db = openDb();
    let result: VerifiedUser | null = user();
    const verify: VerifySession = async () => result;
    const auth = makeAuth({ db, verify });

    await auth.resolve("session-1");
    result = null;
    time = 1_000 + SESSION_TTL_SECONDS;

    expect(await auth.resolve("session-1")).toBeNull();
    expect(db.sessions.get(hashSession("session-1"))).toBeNull();
  });

  test("a verified user without an email resolves to null and caches nothing", async () => {
    const db = openDb();
    const verify: VerifySession = async () => user({ email: "   " });
    const auth = makeAuth({ db, verify });

    expect(await auth.resolve("session-1")).toBeNull();
    expect(db.sessions.get(hashSession("session-1"))).toBeNull();
    expect(db.users.get("u1")).toBeNull();
  });

  test("re-verification updates a changed name and email", async () => {
    const db = openDb();
    let result: VerifiedUser | null = user({ email: "old@example.com", name: "Old" });
    const verify: VerifySession = async () => result;
    const auth = makeAuth({ db, verify });

    const first = await auth.resolve("session-1");
    result = user({ email: "new@example.com", name: "New" });
    time = 1_000 + SESSION_TTL_SECONDS;
    const second = await auth.resolve("session-1");

    expect(second).toMatchObject({ id: "u1", email: "new@example.com", name: "New" });
    expect(second?.createdAt).toBe(first?.createdAt);
    expect(db.users.get("u1")).toMatchObject({ email: "new@example.com", name: "New" });
  });

  test("an empty or whitespace-only session id resolves to null without verifying", async () => {
    const db = openDb();
    let calls = 0;
    const verify: VerifySession = async () => {
      calls += 1;
      return user();
    };
    const auth = makeAuth({ db, verify });

    expect(await auth.resolve("")).toBeNull();
    expect(await auth.resolve("   ")).toBeNull();
    expect(calls).toBe(0);
  });

  test("a verifier that throws makes resolve reject and caches nothing", async () => {
    const db = openDb();
    const verify: VerifySession = async () => {
      throw new Error("basebox is down");
    };
    const auth = makeAuth({ db, verify });

    await expect(auth.resolve("session-1")).rejects.toThrow("basebox is down");
    expect(db.sessions.get(hashSession("session-1"))).toBeNull();
  });

  test("honours a custom ttlSeconds", async () => {
    const db = openDb();
    let calls = 0;
    const verify: VerifySession = async () => {
      calls += 1;
      return user();
    };
    const auth = makeAuth({ db, verify, ttlSeconds: 60 });

    await auth.resolve("session-1");
    expect(db.sessions.get(hashSession("session-1"))?.expiresAt).toBe(1_060);

    time = 1_059;
    await auth.resolve("session-1");
    expect(calls).toBe(1);

    time = 1_060;
    await auth.resolve("session-1");
    expect(calls).toBe(2);
  });
});

describe("Auth.isAllowed", () => {
  const authWith = (allowedEmails: string[]) =>
    makeAuth({ db: openDb(), verify: async () => null, allowedEmails });

  test("allows a listed email", () => {
    expect(authWith(["ana@example.com"]).isAllowed({ email: "ana@example.com" })).toBe(true);
  });

  test("allows the same email in different case and with spaces", () => {
    expect(authWith(["ana@example.com"]).isAllowed({ email: "  Ana@Example.COM " })).toBe(true);
  });

  test("refuses an unlisted email", () => {
    expect(authWith(["ana@example.com"]).isAllowed({ email: "bob@example.com" })).toBe(false);
  });

  test("an empty allowlist refuses everyone", () => {
    expect(authWith([]).isAllowed({ email: "ana@example.com" })).toBe(false);
  });

  test("matches allowlist entries given in mixed case and with spaces", () => {
    const auth = authWith([" Ana@Example.COM ", "", "   ", " Bob@Example.io "]);

    expect(auth.isAllowed({ email: "ana@example.com" })).toBe(true);
    expect(auth.isAllowed({ email: "bob@example.io" })).toBe(true);
    expect(auth.isAllowed({ email: "eve@example.com" })).toBe(false);
  });
});

describe("Auth.userFromRequest", () => {
  test("returns the user behind a valid bearer token", async () => {
    const db = openDb();
    let calls = 0;
    const verify: VerifySession = async () => {
      calls += 1;
      return user();
    };

    const resolved = await makeAuth({ db, verify }).userFromRequest(request("Bearer session-1"));

    expect(resolved?.id).toBe("u1");
    expect(calls).toBe(1);
  });

  test("returns null without a header and does not verify", async () => {
    const db = openDb();
    let calls = 0;
    const verify: VerifySession = async () => {
      calls += 1;
      return user();
    };

    expect(await makeAuth({ db, verify }).userFromRequest(request())).toBeNull();
    expect(calls).toBe(0);
  });
});

describe("Auth.forget", () => {
  test("deletes the cached row so the next resolve verifies again", async () => {
    const db = openDb();
    let calls = 0;
    const verify: VerifySession = async () => {
      calls += 1;
      return user();
    };
    const auth = makeAuth({ db, verify });

    await auth.resolve("session-1");
    auth.forget(request("Bearer session-1"));

    expect(db.sessions.get(hashSession("session-1"))).toBeNull();
    await auth.resolve("session-1");
    expect(calls).toBe(2);
  });

  test("does nothing without a token", () => {
    const db = openDb();
    db.users.upsert(user());
    const hash = hashSession("session-1");
    db.sessions.put({ tokenHash: hash, userId: "u1", checkedAt: 1_000, expiresAt: 2_000 });

    makeAuth({ db, verify: async () => null }).forget(request());

    expect(db.sessions.get(hash)).not.toBeNull();
  });
});

describe("baseboxVerifier", () => {
  test("returns null when Basebox is unreachable", async () => {
    const payload = Buffer.from(JSON.stringify({ organization_id: "org", project_id: "proj" })).toString(
      "base64",
    );
    const verify = baseboxVerifier({
      publicKey: `bb_anon_${payload}`,
      baseUrl: "http://127.0.0.1:9",
    });

    expect(await verify("session-1")).toBeNull();
  });
});
