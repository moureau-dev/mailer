import { and, count, desc, eq, lt, type SQL } from "drizzle-orm";
import type { Email, EmailFilter, EmailInput, Page } from "../../../../types";
import { emails } from "../../schema.ts";
import { Repository } from "../repository.ts";

/** The page size when a filter names none. */
export const DEFAULT_PAGE_SIZE = 25;
/** The largest page a caller may ask for. */
export const MAX_PAGE_SIZE = 100;

/** The send log. */
export class EmailsRepository extends Repository {
  /** Writes one row and returns it. */
  insert({ email, at }: { email: EmailInput; at?: number }): Email {
    const row = this.orm
      .insert(emails)
      .values({
        apiKeyId: email.apiKeyId,
        apiKeyName: email.apiKeyName,
        sentBy: email.sentBy,
        templateSlug: email.templateSlug,
        fromAddress: email.fromAddress,
        recipients: email.recipients,
        subject: email.subject,
        status: email.status,
        error: email.error,
        messageId: email.messageId,
        createdAt: at ?? this.now(),
      })
      .returning()
      .get();
    if (!row) throw new Error("the database did not return the inserted email");
    return row;
  }

  /** The row with this id, or null. */
  get(id: string): Email | null {
    return this.orm.select().from(emails).where(eq(emails.id, id)).get() ?? null;
  }

  /** One page of the log, newest first. */
  list(filter: EmailFilter = {}): Page<Email> {
    const page = filter.page !== undefined && Number.isInteger(filter.page) && filter.page >= 1 ? filter.page : 1;
    const pageSize =
      filter.pageSize === undefined || !Number.isInteger(filter.pageSize) || filter.pageSize < 1
        ? DEFAULT_PAGE_SIZE
        : Math.min(filter.pageSize, MAX_PAGE_SIZE);
    const conditions: SQL[] = [];
    if (filter.status !== undefined) conditions.push(eq(emails.status, filter.status));
    if (filter.templateSlug !== undefined) conditions.push(eq(emails.templateSlug, filter.templateSlug));
    if (filter.apiKeyId !== undefined) conditions.push(eq(emails.apiKeyId, filter.apiKeyId));
    const where = and(...conditions);
    const items = this.orm
      .select()
      .from(emails)
      .where(where)
      .orderBy(desc(emails.createdAt), desc(emails.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize)
      .all();
    const total = this.orm.select({ total: count() }).from(emails).where(where).get()?.total ?? 0;
    return { items, page, pageSize, total };
  }

  /** Deletes every row created before `olderThan`, and returns how many. */
  prune(olderThan: number): number {
    return this.orm
      .delete(emails)
      .where(lt(emails.createdAt, olderThan))
      .returning({ id: emails.id })
      .all().length;
  }
}
