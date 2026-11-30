import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { EmailInput } from "../../../../types";
import type { RepositoryDeps } from "../repository.ts";
import { openTemporaryDatabase } from "../../testing.ts";
import { DEFAULT_PAGE_SIZE, EmailsRepository, MAX_PAGE_SIZE } from "./emails.ts";

type TemporaryDatabase = RepositoryDeps & { close: () => void };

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

describe("EmailsRepository", () => {
  let handles: TemporaryDatabase;
  let repo: EmailsRepository;

  beforeEach(() => {
    handles = openTemporaryDatabase();
    repo = new EmailsRepository(handles);
  });

  afterEach(() => {
    handles.close();
  });

  function insertKey(id: string, name: string): void {
    handles.db
      .query("INSERT INTO api_keys (id, name, prefix, hash, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(id, name, `mlr_${id}`, `hash-${id}`, "ada@example.com", 1);
  }

  test("insert returns the stored row", () => {
    const input = email({ templateSlug: "welcome", sentBy: "cli", messageId: "msg-1" });
    const row = repo.insert({ email: input, at: 1_700_000_000 });

    expect(row.id.length).toBeGreaterThan(0);
    expect(row).toMatchObject(input);
    expect(row.createdAt).toBe(1_700_000_000);
  });

  test("recipients round-trips with its three arrays", () => {
    const recipients = {
      to: ["ada@example.com", "grace@example.com"],
      cc: ["cc@example.com"],
      bcc: ["bcc@example.com"],
    };
    const row = repo.insert({ email: email({ recipients }) });

    expect(repo.get(row.id)?.recipients).toEqual(recipients);
  });

  test("a sent row has a message id and no error", () => {
    const row = repo.insert({ email: email({ status: "sent", messageId: "msg-1", error: null }) });

    expect(repo.get(row.id)).toMatchObject({ status: "sent", messageId: "msg-1", error: null });
  });

  test("a failed row keeps its error text", () => {
    const row = repo.insert({
      email: email({ status: "failed", messageId: null, error: "the relay rejected the message" }),
    });

    expect(repo.get(row.id)).toMatchObject({
      status: "failed",
      messageId: null,
      error: "the relay rejected the message",
    });
  });

  test("get of an unknown id is null", () => {
    expect(repo.get("no-such-id")).toBeNull();
  });

  test("list with no filter returns newest first, with the default page size and the total", () => {
    for (const at of [100, 101, 102, 103, 104]) repo.insert({ email: email(), at });

    const page = repo.list();

    expect(page.items.map((row) => row.createdAt)).toEqual([104, 103, 102, 101, 100]);
    expect(page.page).toBe(1);
    expect(page.pageSize).toBe(DEFAULT_PAGE_SIZE);
    expect(page.total).toBe(5);
  });

  test("rows of the same second come back with the higher id first", () => {
    const ids = [1, 2, 3].map(() => repo.insert({ email: email(), at: 50 }).id);

    const listed = repo.list().items.map((row) => row.id);

    expect(listed).toEqual([...ids].sort().reverse());
  });

  test("paging with a page size of 2 walks five rows in pages of 2, 2 and 1", () => {
    for (const at of [1, 2, 3, 4, 5]) repo.insert({ email: email(), at });
    const pages = [1, 2, 3].map((page) => repo.list({ page, pageSize: 2 }));

    expect(pages.map((page) => page.items.map((row) => row.createdAt))).toEqual([
      [5, 4],
      [3, 2],
      [1],
    ]);
    expect(pages.every((page) => page.total === 5)).toBe(true);
    expect(new Set(pages.flatMap((page) => page.items.map((row) => row.id))).size).toBe(5);
  });

  test("a page past the end is empty and still reports the total", () => {
    for (const at of [1, 2, 3, 4, 5]) repo.insert({ email: email(), at });

    const page = repo.list({ page: 4, pageSize: 2 });

    expect(page.items).toEqual([]);
    expect(page.total).toBe(5);
  });

  test("a page size of 0 uses the default", () => {
    repo.insert({ email: email(), at: 1 });

    expect(repo.list({ pageSize: 0 }).pageSize).toBe(DEFAULT_PAGE_SIZE);
  });

  test("a page size of 1000 is capped at the maximum", () => {
    expect(repo.list({ pageSize: 1000 }).pageSize).toBe(MAX_PAGE_SIZE);
  });

  test("page 0 is page 1", () => {
    for (const at of [1, 2, 3]) repo.insert({ email: email(), at });

    const first = repo.list({ page: 1, pageSize: 2 });
    const zero = repo.list({ page: 0, pageSize: 2 });

    expect(zero.page).toBe(1);
    expect(zero.items.map((row) => row.id)).toEqual(first.items.map((row) => row.id));
  });

  test("the status filter narrows the list and the total", () => {
    repo.insert({ email: email({ status: "sent", subject: "one" }), at: 1 });
    repo.insert({ email: email({ status: "sent", subject: "two" }), at: 2 });
    repo.insert({ email: email({ status: "failed", subject: "three" }), at: 3 });

    const page = repo.list({ status: "sent" });

    expect(page.items.map((row) => row.subject)).toEqual(["two", "one"]);
    expect(page.total).toBe(2);
  });

  test("the template slug filter narrows the list and the total", () => {
    repo.insert({ email: email({ templateSlug: "welcome", subject: "one" }), at: 1 });
    repo.insert({ email: email({ templateSlug: "receipt", subject: "two" }), at: 2 });
    repo.insert({ email: email({ templateSlug: "welcome", subject: "three" }), at: 3 });

    const page = repo.list({ templateSlug: "welcome" });

    expect(page.items.map((row) => row.subject)).toEqual(["three", "one"]);
    expect(page.total).toBe(2);
  });

  test("the api key filter narrows the list and the total", () => {
    insertKey("key-1", "CI");
    insertKey("key-2", "Portal");
    repo.insert({ email: email({ apiKeyId: "key-1", subject: "one" }), at: 1 });
    repo.insert({ email: email({ apiKeyId: "key-2", subject: "two" }), at: 2 });
    repo.insert({ email: email({ apiKeyId: "key-1", subject: "three" }), at: 3 });

    const page = repo.list({ apiKeyId: "key-1" });

    expect(page.items.map((row) => row.subject)).toEqual(["three", "one"]);
    expect(page.total).toBe(2);
  });

  test("two filters combine with AND", () => {
    insertKey("key-1", "CI");
    insertKey("key-2", "Portal");
    repo.insert({ email: email({ apiKeyId: "key-1", templateSlug: "welcome", status: "sent", subject: "one" }), at: 1 });
    repo.insert({ email: email({ apiKeyId: "key-1", templateSlug: "receipt", status: "sent", subject: "two" }), at: 2 });
    repo.insert({ email: email({ apiKeyId: "key-2", templateSlug: "welcome", status: "failed", subject: "three" }), at: 3 });
    repo.insert({ email: email({ apiKeyId: null, templateSlug: "receipt", status: "failed", subject: "four" }), at: 4 });

    const page = repo.list({ status: "sent", templateSlug: "welcome" });

    expect(page.items.map((row) => row.subject)).toEqual(["one"]);
    expect(page.total).toBe(1);
  });

  test("deleting the key leaves its emails with no key id and the key name unchanged", () => {
    insertKey("key-1", "CI");
    const row = repo.insert({ email: email({ apiKeyId: "key-1", apiKeyName: "CI" }), at: 1 });

    handles.db.query("DELETE FROM api_keys WHERE id = 'key-1'").run();

    expect(repo.get(row.id)).toMatchObject({ apiKeyId: null, apiKeyName: "CI" });
  });

  test("prune removes only rows created before the given time and returns the count", () => {
    for (const at of [100, 200, 300]) repo.insert({ email: email(), at });

    expect(repo.prune(200)).toBe(1);
    expect(repo.list().items.map((row) => row.createdAt)).toEqual([300, 200]);
  });
});
