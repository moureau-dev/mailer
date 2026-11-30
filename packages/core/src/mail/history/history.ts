import type { Db } from "../../platform/db";
import { MailerError, type Email, type EmailFilter, type Page } from "../../types";

/** Seconds in a day. */
export const DAY_SECONDS = 86_400;

/** One page of the send log, newest first. */
export function listEmails({ db, filter }: { db: Db; filter?: EmailFilter }): Page<Email> {
  return db.emails.list(filter);
}

function refuseEmail(id: string): never {
  throw new MailerError({
    code: "EMAIL_NOT_FOUND",
    message: "Email not found",
    details: { id },
  });
}

/**
 * One row of the send log. When `apiKeyId` is given, a row sent by another key
 * is reported as missing.
 */
export function getEmail({ db, id, apiKeyId }: { db: Db; id: string; apiKeyId?: string }): Email {
  const email = db.emails.get(id);
  if (email === null) refuseEmail(id);
  if (apiKeyId !== undefined && email.apiKeyId !== apiKeyId) refuseEmail(id);
  return email;
}

/** Deletes log rows past their retention and sessions past their expiry. */
export function prune({
  db,
  retentionDays,
  now,
}: {
  db: Db;
  retentionDays: number;
  now?: number;
}): { emails: number; sessions: number } {
  if (!Number.isInteger(retentionDays) || retentionDays <= 0) {
    throw new RangeError(`retentionDays must be a positive integer, got ${retentionDays}`);
  }
  const current = now ?? Math.floor(Date.now() / 1000);
  const emails = db.emails.prune(current - retentionDays * DAY_SECONDS);
  const sessions = db.sessions.prune(current);
  return { emails, sessions };
}
