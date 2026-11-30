import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "../../platform/db";
import { temporaryDb } from "../../platform/db/testing.ts";
import { MailerError, type EmailInput } from "../../types";
import { DAY_SECONDS, getEmail, listEmails, prune } from "./history.ts";

const baseEmail: EmailInput = {
  apiKeyId: null,
  apiKeyName: null,
  sentBy: null,
  templateSlug: null,
  fromAddress: "noreply@example.com",
  recipients: { to: ["ada@example.com"], cc: [], bcc: [] },
  subject: "Hello",
  status: "sent",
  error: null,
  messageId: "msg-1",
};

const email = (overrides: Partial<EmailInput> = {}): EmailInput => ({ ...baseEmail, ...overrides });

function caught(run: () => unknown): MailerError {
  try {
    run();
  } catch (error) {
    if (error instanceof MailerError) return error;
    throw error;
  }
  throw new Error("expected a MailerError");
}

describe("history", () => {
  let db: Db;

  beforeEach(() => {
    db = temporaryDb();
  });

  afterEach(() => {
    db.close();
  });

  function createKey(name: string) {
    return db.apiKeys.create({ name, prefix: `mlr_${name}`, hash: `hash-${name}`, by: "ada@example.com" });
  }

  function seedSession(tokenHash: string, expiresAt: number): void {
    db.users.upsert({ id: "user-1", email: "ada@example.com" });
    db.sessions.put({ tokenHash, userId: "user-1", checkedAt: 0, expiresAt });
  }

  describe("listEmails", () => {
    test("returns the seeded rows newest first with the right total", () => {
      const ids = [100, 101, 102].map((at) => db.emails.insert({ email: email(), at }).id);

      const page = listEmails({ db });

      expect(page.items.map((row) => row.id)).toEqual([...ids].reverse());
      expect(page.total).toBe(3);
      expect(page.page).toBe(1);
    });

    test("returns only the failed rows when filtered by status", () => {
      db.emails.insert({ email: email({ status: "sent" }), at: 100 });
      const failed = db.emails.insert({ email: email({ status: "failed", error: "rejected" }), at: 101 }).id;
      db.emails.insert({ email: email({ status: "sent" }), at: 102 });

      const page = listEmails({ db, filter: { status: "failed" } });

      expect(page.items.map((row) => row.id)).toEqual([failed]);
      expect(page.total).toBe(1);
    });
  });

  describe("getEmail", () => {
    test("returns a row by id", () => {
      const row = db.emails.insert({ email: email({ subject: "Reset code" }), at: 100 });

      expect(getEmail({ db, id: row.id })).toMatchObject({
        id: row.id,
        subject: "Reset code",
        status: "sent",
        createdAt: 100,
      });
    });

    test("throws EMAIL_NOT_FOUND for an unknown id", () => {
      const error = caught(() => getEmail({ db, id: "no-such-id" }));

      expect(error.code).toBe("EMAIL_NOT_FOUND");
      expect(error.details).toEqual({ id: "no-such-id" });
    });

    test("returns the row when the sending key asks for it", () => {
      const key = createKey("sending");
      const row = db.emails.insert({ email: email({ apiKeyId: key.id, apiKeyName: key.name }), at: 100 });

      expect(getEmail({ db, id: row.id, apiKeyId: key.id }).id).toBe(row.id);
    });

    test("throws EMAIL_NOT_FOUND with the same message when another key asks", () => {
      const sending = createKey("sending");
      const other = createKey("other");
      const row = db.emails.insert({ email: email({ apiKeyId: sending.id, apiKeyName: sending.name }), at: 100 });

      const missing = caught(() => getEmail({ db, id: "no-such-id" }));
      const foreign = caught(() => getEmail({ db, id: row.id, apiKeyId: other.id }));

      expect(foreign.code).toBe("EMAIL_NOT_FOUND");
      expect(foreign.message).toBe(missing.message);
      expect(foreign.details).toEqual({ id: row.id });
    });

    test("throws EMAIL_NOT_FOUND for a row with no key asked for with a key id", () => {
      const key = createKey("sending");
      const row = db.emails.insert({ email: email({ apiKeyId: null }), at: 100 });

      const error = caught(() => getEmail({ db, id: row.id, apiKeyId: key.id }));

      expect(error.code).toBe("EMAIL_NOT_FOUND");
      expect(error.details).toEqual({ id: row.id });
    });
  });

  describe("prune", () => {
    const now = 1_700_000_000;
    const retentionDays = 90;
    const cutoff = now - retentionDays * DAY_SECONDS;

    test("keeps the boundary row, deletes one second older, and reports the email count", () => {
      const older = db.emails.insert({ email: email(), at: cutoff - 1 }).id;
      const boundary = db.emails.insert({ email: email(), at: cutoff }).id;
      const newer = db.emails.insert({ email: email(), at: cutoff + 1 }).id;
      const current = db.emails.insert({ email: email(), at: now }).id;

      const counts = prune({ db, retentionDays, now });

      expect(counts.emails).toBe(1);
      expect(db.emails.get(older)).toBeNull();
      expect(db.emails.get(boundary)?.id).toBe(boundary);
      expect(db.emails.get(newer)?.id).toBe(newer);
      expect(db.emails.get(current)?.id).toBe(current);
    });

    test("deletes sessions expiring at or before now, keeps later ones, and reports the count", () => {
      seedSession("expired", now - 1);
      seedSession("at-now", now);
      seedSession("later", now + 1);

      const counts = prune({ db, retentionDays, now });

      expect(counts.sessions).toBe(2);
      expect(db.sessions.get("expired")).toBeNull();
      expect(db.sessions.get("at-now")).toBeNull();
      expect(db.sessions.get("later")).not.toBeNull();
    });

    test("throws RangeError and deletes nothing for a retention that is not a positive integer", () => {
      const row = db.emails.insert({ email: email(), at: now - 365 * DAY_SECONDS }).id;
      seedSession("expired", now - 1);

      for (const invalid of [0, -1, 1.5]) {
        expect(() => prune({ db, retentionDays: invalid, now })).toThrow(RangeError);
        expect(db.emails.get(row)?.id).toBe(row);
        expect(db.sessions.get("expired")).not.toBeNull();
      }
    });
  });
});
