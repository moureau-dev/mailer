import type { VariableValues } from "./variables.ts";

export type EmailStatus = "sent" | "failed";

export const EMAIL_STATUSES: readonly EmailStatus[] = ["sent", "failed"];

/** Who an email went to, each a bare address. */
export interface Recipients {
  to: string[];
  cc: string[];
  bcc: string[];
}

/** One row of the send log. Message bodies are not kept. */
export interface Email {
  id: string;
  /** The key that sent it, or null for a test send, the command line, or a deleted key. */
  apiKeyId: string | null;
  /** The key's name when it sent, kept so the log survives a deleted key. */
  apiKeyName: string | null;
  /** The person's email for a test send, `cli` for the command line, else null. */
  sentBy: string | null;
  templateSlug: string | null;
  fromAddress: string;
  recipients: Recipients;
  subject: string;
  status: EmailStatus;
  error: string | null;
  /** The id the relay gave the message. */
  messageId: string | null;
  createdAt: number;
}

/** What the send pipeline writes to the log. */
export type EmailInput = Omit<Email, "id" | "createdAt">;

/** Which rows of the log to list. Pages start at 1. */
export interface EmailFilter {
  page?: number;
  pageSize?: number;
  status?: EmailStatus;
  templateSlug?: string;
  apiKeyId?: string;
}

/** One page of a longer list. */
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

/**
 * One email to send. Either `template` (with `variables`) or raw content
 * (`html`, `text` or both, with a `subject`), never both.
 */
export interface SendMessage {
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  /** Falls back to the template's From, then to the instance default. */
  from?: string;
  replyTo?: string;
  /** Required for raw content. For a template it replaces the template's subject. */
  subject?: string;
  template?: string;
  variables?: VariableValues;
  html?: string;
  text?: string;
}

/**
 * Who is sending: an API key, a signed-in person, or the command line. A key
 * send carries `by` when a person made it from the dashboard as that key.
 */
export type Sender =
  | { kind: "key"; keyId: string; keyName: string; by?: string }
  | { kind: "user"; email: string }
  | { kind: "cli" };

/** The most recipients one send may have, counting to, cc and bcc. */
export const MAX_RECIPIENTS = 50;
