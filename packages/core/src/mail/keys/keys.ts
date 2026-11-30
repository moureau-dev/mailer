import { createHash, randomBytes } from "node:crypto";
import type { Db } from "../../platform/db";
import {
  API_KEY_PREFIX,
  MailerError,
  type ApiKey,
  type ApiKeyRecord,
  type IssuedApiKey,
} from "../../types";

/** How many characters of a secret are shown in a list. */
export const KEY_PREFIX_LENGTH = 12;
/** The longest name a key may have. */
export const MAX_KEY_NAME_LENGTH = 64;
/** How stale `lastUsedAt` may get before a verification writes it again, in seconds. */
export const TOUCH_INTERVAL_SECONDS = 60;

const SECRET_BYTES = 32;
/** 32 random bytes in base64url, without padding. */
const SECRET_LENGTH = 43;
const SECRET_PATTERN = new RegExp(`^${API_KEY_PREFIX}[A-Za-z0-9_-]{${SECRET_LENGTH}}$`);

/** A fresh secret: the prefix, then 32 random bytes in base64url. */
export function generateSecret(): string {
  return API_KEY_PREFIX + randomBytes(SECRET_BYTES).toString("base64url");
}

/** SHA-256 of a secret, in hex. */
export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** The first characters of a secret, enough to tell keys apart. */
export function prefixOf(secret: string): string {
  return secret.slice(0, KEY_PREFIX_LENGTH);
}

/** Whether a string has the form of a secret this module generates. */
export function looksLikeSecret(value: string): boolean {
  return SECRET_PATTERN.test(value);
}

function toApiKey({ hash: _hash, ...key }: ApiKeyRecord): ApiKey {
  return key;
}

/** Creates a key and returns it with its secret. */
export function createKey({ db, name, by }: { db: Db; name: string; by: string }): IssuedApiKey {
  const trimmed = name.trim();
  if (trimmed === "" || trimmed.length > MAX_KEY_NAME_LENGTH) {
    throw new MailerError({
      code: "VALIDATION",
      message: "Invalid key name",
      details: { field: "name" },
    });
  }

  const secret = generateSecret();
  const record = db.apiKeys.create({
    name: trimmed,
    prefix: prefixOf(secret),
    hash: hashSecret(secret),
    by,
  });
  return { key: toApiKey(record), secret };
}

/** Every key, newest first, without hashes or secrets. */
export function listKeys({ db }: { db: Db }): ApiKey[] {
  return db.apiKeys.list().map(toApiKey);
}

/** One key, without its hash or secret. */
export function getKey({ db, id }: { db: Db; id: string }): ApiKey {
  const record = db.apiKeys.get(id);
  if (record === null) {
    throw new MailerError({
      code: "KEY_NOT_FOUND",
      message: "API key not found",
      details: { id },
    });
  }
  return toApiKey(record);
}

/** Replaces a key's secret and returns the key with the new one. */
export function rotateKey({ db, id }: { db: Db; id: string }): IssuedApiKey {
  const secret = generateSecret();
  const record = db.apiKeys.rotate({ id, prefix: prefixOf(secret), hash: hashSecret(secret) });
  if (record === null) {
    throw new MailerError({
      code: "KEY_NOT_FOUND",
      message: "API key not found",
      details: { id },
    });
  }
  return { key: toApiKey(record), secret };
}

/** Deletes a key. */
export function deleteKey({ db, id }: { db: Db; id: string }): void {
  if (!db.apiKeys.delete(id)) {
    throw new MailerError({
      code: "KEY_NOT_FOUND",
      message: "API key not found",
      details: { id },
    });
  }
}

/** The key a secret belongs to, or null. Records the use. */
export function verifyKey({
  db,
  secret,
  now = Math.floor(Date.now() / 1000),
}: {
  db: Db;
  secret: string;
  now?: number;
}): ApiKey | null {
  if (!looksLikeSecret(secret)) return null;

  const record = db.apiKeys.getByHash(hashSecret(secret));
  if (record === null) return null;

  if (record.lastUsedAt === null || now - record.lastUsedAt > TOUCH_INTERVAL_SECONDS) {
    db.apiKeys.touch({ id: record.id, at: now });
    return toApiKey({ ...record, lastUsedAt: now });
  }
  return toApiKey(record);
}
