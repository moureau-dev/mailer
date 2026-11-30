import type { Email, EmailStatus } from "../api.ts";

/** The page size the log is read in. */
export const PAGE_SIZE = 25;

/** What the list is narrowed by. An empty string means no filter. */
export interface EmailFilters {
  page: number;
  status: EmailStatus | "";
  template: string;
}

/** The filters a fresh screen starts with. */
export const NO_FILTERS: EmailFilters = { page: 1, status: "", template: "" };

/** The query to send: the page, the page size, and only the filters that are set. */
export function toQuery(filters: EmailFilters): {
  page: number;
  pageSize: number;
  status?: EmailStatus;
  template?: string;
} {
  const query: { page: number; pageSize: number; status?: EmailStatus; template?: string } = {
    page: filters.page,
    pageSize: PAGE_SIZE,
  };
  if (filters.status !== "") query.status = filters.status;
  if (filters.template !== "") query.template = filters.template;
  return query;
}

/** A string that changes whenever the query would. */
export function queryKey(filters: EmailFilters): string {
  return JSON.stringify(toQuery(filters));
}

/** Whether any filter is set (the page does not count). */
export function hasFilters(filters: EmailFilters): boolean {
  return filters.status !== "" || filters.template !== "";
}

/** How many pages a total makes, at least 1. */
export function pageCount({ total, pageSize }: { total: number; pageSize: number }): number {
  if (pageSize < 1) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

/** "Showing 26-50 of 120", or "No emails" for a total of 0. */
export function rangeLabel({ page, pageSize, total }: { page: number; pageSize: number; total: number }): string {
  if (total <= 0) return "No emails";
  const start = (Math.max(1, page) - 1) * pageSize + 1;
  if (start > total) return `Showing 0 of ${total}`;
  const end = Math.min(page * pageSize, total);
  return `Showing ${start}-${end} of ${total}`;
}

/** The first recipient, and how many more: "ana@example.com" or "ana@example.com and 2 more". Counts to, cc and bcc. */
export function recipientSummary(email: Pick<Email, "recipients">): string {
  const all = [...email.recipients.to, ...email.recipients.cc, ...email.recipients.bcc];
  const first = all[0] ?? "";
  if (all.length <= 1) return first;
  return `${first} and ${all.length - 1} more`;
}

/**
 * Who sent it: the key's name, "Test send by <email>", "Command line", or "A
 * deleted key". A test a person sent as a key names both.
 */
export function senderLabel(email: Pick<Email, "apiKeyId" | "apiKeyName" | "sentBy">): string {
  if (email.apiKeyName !== null) {
    const key = email.apiKeyId !== null ? email.apiKeyName : `A deleted key (${email.apiKeyName})`;
    return email.sentBy !== null ? `${key}, test by ${email.sentBy}` : key;
  }
  if (email.sentBy === "cli") return "Command line";
  if (email.sentBy !== null) return `Test send by ${email.sentBy}`;
  return "Unknown";
}
