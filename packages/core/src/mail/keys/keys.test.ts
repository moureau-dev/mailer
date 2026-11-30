import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import type { Db } from "../../platform/db";
import { temporaryDb } from "../../platform/db/testing.ts";
import {
  API_KEY_PREFIX,
  isMailerError,
  MailerError,
  type IssuedApiKey,
} from "../../types";
import {
  createKey,
  deleteKey,
  generateSecret,
  getKey,
  hashSecret,
  KEY_PREFIX_LENGTH,
  listKeys,
  looksLikeSecret,
  MAX_KEY_NAME_LENGTH,
  prefixOf,
  rotateKey,
  TOUCH_INTERVAL_SECONDS,
  verifyKey,
} from "./keys.ts";

const by = "ana@example.com";
const firstUse = 1_800_000_000;

let db: Db;

beforeEach(() => {
  db = temporaryDb();
});

afterEach(() => {
  db.close();
  setSystemTime();
});

function issue(name: string): IssuedApiKey {
  return createKey({ db, name, by });
}

function caught(run: () => unknown): MailerError {
  try {
    run();
  } catch (error) {
    if (isMailerError(error)) return error;
    throw error;
  }
  throw new Error("expected a MailerError");
}

describe("generateSecret", () => {
  test("starts with the prefix", () => {
    expect(generateSecret().startsWith(API_KEY_PREFIX)).toBe(true);
  });

  test("is the prefix followed by 43 characters", () => {
    expect(generateSecret()).toHaveLength(API_KEY_PREFIX.length + 43);
  });

  test("passes looksLikeSecret", () => {
    expect(looksLikeSecret(generateSecret())).toBe(true);
  });

  test("differs between calls", () => {
    expect(generateSecret()).not.toBe(generateSecret());
  });
});

describe("hashSecret", () => {
  test("is the SHA-256 of the secret in hex", () => {
    expect(hashSecret("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("looksLikeSecret", () => {
  test("refuses a value without the prefix", () => {
    expect(looksLikeSecret("a".repeat(API_KEY_PREFIX.length + 43))).toBe(false);
  });

  test("refuses a value with a wrong prefix", () => {
    expect(looksLikeSecret("mlx_" + "a".repeat(43))).toBe(false);
  });

  test("refuses a value that is too short", () => {
    expect(looksLikeSecret(API_KEY_PREFIX + "a".repeat(42))).toBe(false);
  });

  test("refuses a value that is too long", () => {
    expect(looksLikeSecret(API_KEY_PREFIX + "a".repeat(44))).toBe(false);
  });

  test("refuses a value with a character outside the alphabet", () => {
    expect(looksLikeSecret(API_KEY_PREFIX + "a".repeat(42) + "!")).toBe(false);
  });
});

describe("prefixOf", () => {
  test("is the first KEY_PREFIX_LENGTH characters", () => {
    expect(prefixOf("mlr_abcdefghijklmnop")).toBe("mlr_abcdefgh");
  });
});

describe("createKey", () => {
  test("returns a secret that verifies", () => {
    const { key, secret } = issue("billing");

    expect(verifyKey({ db, secret, now: firstUse })?.id).toBe(key.id);
  });

  test("stores the prefix of the secret", () => {
    const { key, secret } = issue("billing");

    expect(key.prefix).toBe(secret.slice(0, KEY_PREFIX_LENGTH));
  });

  test("trims the name", () => {
    const { key } = issue("  billing  ");

    expect(key.name).toBe("billing");
  });

  test("stores the hash of the secret", () => {
    const { key, secret } = issue("billing");

    expect(db.apiKeys.get(key.id)?.hash).toBe(hashSecret(secret));
  });

  test("stores no part of the secret beyond its prefix", () => {
    const { key, secret } = issue("billing");
    const row = db.apiKeys.get(key.id);
    if (row === null) throw new Error("the key row is missing");
    const randomPart = secret.slice(API_KEY_PREFIX.length);

    for (const value of Object.values(row)) {
      if (typeof value === "string") expect(value).not.toContain(randomPart);
    }
  });

  test("returns a key without a hash", () => {
    const { key } = issue("billing");

    expect("hash" in key).toBe(false);
  });

  test("refuses an empty name", () => {
    const error = caught(() => createKey({ db, name: "", by }));

    expect(error.code).toBe("VALIDATION");
    expect(error.details.field).toBe("name");
  });

  test("refuses a name longer than the maximum", () => {
    const error = caught(() => createKey({ db, name: "a".repeat(MAX_KEY_NAME_LENGTH + 1), by }));

    expect(error.code).toBe("VALIDATION");
    expect(error.details.field).toBe("name");
  });

  test("accepts a name of exactly the maximum length", () => {
    const name = "a".repeat(MAX_KEY_NAME_LENGTH);
    const { key } = issue(name);

    expect(key.name).toBe(name);
  });
});

describe("listKeys", () => {
  test("returns the keys newest first", () => {
    setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const older = issue("older");
    setSystemTime(new Date("2026-01-02T00:00:00Z"));
    const newer = issue("newer");

    expect(listKeys({ db }).map((key) => key.id)).toEqual([newer.key.id, older.key.id]);
  });

  test("returns keys without a hash", () => {
    issue("billing");
    const [key] = listKeys({ db });
    if (key === undefined) throw new Error("the key was not listed");

    expect("hash" in key).toBe(false);
  });
});

describe("getKey", () => {
  test("returns the key without a hash", () => {
    const issued = issue("billing");
    const key = getKey({ db, id: issued.key.id });

    expect(key).toEqual(issued.key);
    expect("hash" in key).toBe(false);
  });

  test("an unknown id is KEY_NOT_FOUND", () => {
    expect(() => getKey({ db, id: "missing" })).toThrow("API key not found");
  });
});

describe("rotateKey", () => {
  test("stops the old secret verifying and makes the new one verify", () => {
    const first = issue("billing");

    const rotated = rotateKey({ db, id: first.key.id });

    expect(verifyKey({ db, secret: first.secret, now: firstUse })).toBeNull();
    expect(verifyKey({ db, secret: rotated.secret, now: firstUse })?.id).toBe(first.key.id);
  });

  test("keeps the id and name and sets rotatedAt", () => {
    const first = issue("billing");

    const rotated = rotateKey({ db, id: first.key.id });

    expect(rotated.key.id).toBe(first.key.id);
    expect(rotated.key.name).toBe(first.key.name);
    expect(rotated.key.rotatedAt).toBeNumber();
  });

  test("issues a different secret", () => {
    const first = issue("billing");

    const rotated = rotateKey({ db, id: first.key.id });

    expect(rotated.secret).not.toBe(first.secret);
  });

  test("returns a key without a hash", () => {
    const first = issue("billing");

    const rotated = rotateKey({ db, id: first.key.id });

    expect("hash" in rotated.key).toBe(false);
  });

  test("refuses an unknown id", () => {
    const error = caught(() => rotateKey({ db, id: "missing" }));

    expect(error.code).toBe("KEY_NOT_FOUND");
    expect(error.details.id).toBe("missing");
  });
});

describe("deleteKey", () => {
  test("refuses an unknown id", () => {
    const error = caught(() => deleteKey({ db, id: "missing" }));

    expect(error.code).toBe("KEY_NOT_FOUND");
    expect(error.details.id).toBe("missing");
  });

  test("stops the secret from verifying", () => {
    const { key, secret } = issue("billing");

    deleteKey({ db, id: key.id });

    expect(verifyKey({ db, secret, now: firstUse })).toBeNull();
  });
});

describe("verifyKey", () => {
  test("returns null for a malformed value", () => {
    expect(verifyKey({ db, secret: "not-a-key", now: firstUse })).toBeNull();
  });

  test("returns null for a well formed secret that was never issued", () => {
    expect(verifyKey({ db, secret: generateSecret(), now: firstUse })).toBeNull();
  });

  test("returns a key without a hash", () => {
    const { secret } = issue("billing");

    const key = verifyKey({ db, secret, now: firstUse });
    if (key === null) throw new Error("the key did not verify");

    expect("hash" in key).toBe(false);
  });

  test("sets lastUsedAt on first use", () => {
    const { key, secret } = issue("billing");

    const verified = verifyKey({ db, secret, now: firstUse });

    expect(verified?.lastUsedAt).toBe(firstUse);
    expect(db.apiKeys.get(key.id)?.lastUsedAt).toBe(firstUse);
  });

  test("leaves lastUsedAt alone within the touch interval", () => {
    const { secret } = issue("billing");
    verifyKey({ db, secret, now: firstUse });

    const verified = verifyKey({ db, secret, now: firstUse + 10 });

    expect(verified?.lastUsedAt).toBe(firstUse);
  });

  test("moves lastUsedAt after the touch interval", () => {
    const { secret } = issue("billing");
    verifyKey({ db, secret, now: firstUse });
    const later = firstUse + TOUCH_INTERVAL_SECONDS + 1;

    const verified = verifyKey({ db, secret, now: later });

    expect(verified?.lastUsedAt).toBe(later);
  });
});
