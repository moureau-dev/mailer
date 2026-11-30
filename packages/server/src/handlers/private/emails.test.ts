import { describe, expect, test } from "bun:test";
import { DEFAULT_PAGE_SIZE } from "@mailer/core/platform/db";
import type { Email, EmailInput, Page } from "@mailer/core/types";
import { sessionContext } from "../../middlewares";
import { ANA, call, mount, SESSIONS, testDeps, type TestDeps } from "../../testing.ts";
import { handlers } from "./emails.ts";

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
  messageId: null,
};

function setup() {
  const deps = testDeps();
  const app = mount(handlers({ deps, session: sessionContext(deps) }));
  return { deps, app };
}

function seed(deps: TestDeps, at: number, overrides: Partial<EmailInput> = {}): Email {
  return deps.db.emails.insert({ email: { ...baseEmail, ...overrides }, at });
}

function seedLog(deps: TestDeps) {
  const key = deps.db.apiKeys.create({
    name: "Sending",
    prefix: "mlr_sending",
    hash: "hash-sending",
    by: ANA.email,
  });
  const a = seed(deps, 1, { templateSlug: "welcome", status: "sent" });
  const b = seed(deps, 2, { templateSlug: "welcome", status: "failed" });
  const c = seed(deps, 3, { templateSlug: "reset", status: "sent" });
  const keyed = { apiKeyId: key.id, apiKeyName: key.name };
  const d = seed(deps, 4, { templateSlug: "reset", status: "failed", ...keyed });
  const e = seed(deps, 5, { templateSlug: "welcome", status: "failed", ...keyed });
  return { key, a, b, c, d, e };
}

describe("the send log routes", () => {
  test("listing is 401 without a session", async () => {
    const response = await call(setup().app, { path: "/api/emails" });
    expect(response.status).toBe(401);
    expect(((await response.json()) as { code: string }).code).toBe("UNAUTHORIZED");
  });

  test("listing is 403 for a caller who is not invited", async () => {
    const response = await call(setup().app, { path: "/api/emails", bearer: SESSIONS.bob });
    expect(response.status).toBe(403);
    expect(((await response.json()) as { code: string }).code).toBe("NOT_INVITED");
  });

  test("getting one email is 401 without a session", async () => {
    const { deps, app } = setup();
    const row = seed(deps, 1);
    const response = await call(app, { path: `/api/emails/${row.id}` });
    expect(response.status).toBe(401);
    expect(((await response.json()) as { code: string }).code).toBe("UNAUTHORIZED");
  });

  test("getting one email is 403 for a caller who is not invited", async () => {
    const { deps, app } = setup();
    const row = seed(deps, 1);
    const response = await call(app, { path: `/api/emails/${row.id}`, bearer: SESSIONS.bob });
    expect(response.status).toBe(403);
    expect(((await response.json()) as { code: string }).code).toBe("NOT_INVITED");
  });

  test("the list is newest first on the default page", async () => {
    const { deps, app } = setup();
    const rows = [1, 2, 3, 4, 5].map((at) => seed(deps, at));

    const response = await call(app, { path: "/api/emails", bearer: SESSIONS.ana });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Page<Email>;
    expect(body.items.map((item) => item.id)).toEqual([...rows].reverse().map((row) => row.id));
    expect(body.page).toBe(1);
    expect(body.pageSize).toBe(DEFAULT_PAGE_SIZE);
    expect(body.total).toBe(5);
  });

  test("page and pageSize pick a later page as numbers", async () => {
    const { deps, app } = setup();
    seed(deps, 1);
    const second = seed(deps, 2);
    const third = seed(deps, 3);
    seed(deps, 4);
    seed(deps, 5);

    const response = await call(app, { path: "/api/emails?pageSize=2&page=2", bearer: SESSIONS.ana });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Page<Email>;
    expect(body.items.map((item) => item.id)).toEqual([third.id, second.id]);
    expect(body.page).toBe(2);
    expect(body.pageSize).toBe(2);
    expect(body.total).toBe(5);
  });

  test("status narrows the list and the total", async () => {
    const { deps, app } = setup();
    const { b, d, e } = seedLog(deps);

    const response = await call(app, { path: "/api/emails?status=failed", bearer: SESSIONS.ana });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Page<Email>;
    expect(body.items.map((item) => item.id)).toEqual([e.id, d.id, b.id]);
    expect(body.total).toBe(3);
  });

  test("template narrows the list and the total", async () => {
    const { deps, app } = setup();
    const { a, b, e } = seedLog(deps);

    const response = await call(app, { path: "/api/emails?template=welcome", bearer: SESSIONS.ana });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Page<Email>;
    expect(body.items.map((item) => item.id)).toEqual([e.id, b.id, a.id]);
    expect(body.total).toBe(3);
  });

  test("key narrows the list and the total", async () => {
    const { deps, app } = setup();
    const { key, d, e } = seedLog(deps);

    const response = await call(app, { path: `/api/emails?key=${key.id}`, bearer: SESSIONS.ana });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Page<Email>;
    expect(body.items.map((item) => item.id)).toEqual([e.id, d.id]);
    expect(body.total).toBe(2);
  });

  test("two filters combine", async () => {
    const { deps, app } = setup();
    const { b, e } = seedLog(deps);

    const response = await call(app, {
      path: "/api/emails?status=failed&template=welcome",
      bearer: SESSIONS.ana,
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Page<Email>;
    expect(body.items.map((item) => item.id)).toEqual([e.id, b.id]);
    expect(body.total).toBe(2);
  });

  test("an unknown status is 400 VALIDATION", async () => {
    const response = await call(setup().app, { path: "/api/emails?status=queued", bearer: SESSIONS.ana });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe("VALIDATION");
  });

  test("a non-numeric page is 400 VALIDATION", async () => {
    const response = await call(setup().app, { path: "/api/emails?page=abc", bearer: SESSIONS.ana });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe("VALIDATION");
  });

  test("get returns a row by id", async () => {
    const { deps, app } = setup();
    const row = seed(deps, 1, { templateSlug: "welcome", messageId: "msg-1" });

    const response = await call(app, { path: `/api/emails/${row.id}`, bearer: SESSIONS.ana });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ email: row });
  });

  test("an unknown id is 404 EMAIL_NOT_FOUND", async () => {
    const response = await call(setup().app, { path: "/api/emails/missing", bearer: SESSIONS.ana });
    expect(response.status).toBe(404);
    expect(((await response.json()) as { code: string }).code).toBe("EMAIL_NOT_FOUND");
  });
});
