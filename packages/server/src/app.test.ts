import { describe, expect, test } from "bun:test";
import { createKey } from "@mailer/core/mail/keys";
import { createApp } from "./app.ts";
import { ANA, call, SESSIONS, testDeps } from "./testing.ts";

/** Every route the server answers, and nothing else. Adding or removing one is a change to this list. */
const ROUTES = [
  "DELETE /api/images/:id",
  "DELETE /api/keys/:id",
  "DELETE /api/templates/:id",
  "GET /",
  "GET /api/auth/config",
  "GET /api/emails/",
  "GET /api/emails/:id",
  "GET /api/images/",
  "GET /api/images/:id",
  "GET /api/keys/",
  "GET /api/me",
  "GET /api/templates/",
  "GET /api/templates/:id",
  "GET /app",
  "GET /app/*",
  "GET /assets/*",
  "GET /health",
  "GET /llms.txt",
  "GET /not-invited",
  "GET /v1/emails/:id",
  "PATCH /api/images/:id",
  "POST /api/auth/logout",
  "POST /api/images/",
  "POST /api/images/:id/confirm",
  "POST /api/keys/",
  "POST /api/keys/:id/rotate",
  "POST /api/render",
  "POST /api/templates/",
  "POST /api/templates/:id/test",
  "POST /v1/emails/",
  "PUT /api/templates/:id",
];

/** The routes under /api that need nobody: the pair sign-in itself uses. */
const OPEN: Record<string, true> = {
  "GET /api/auth/config": true,
  "POST /api/auth/logout": true,
};

function mounted(): { method: string; path: string }[] {
  return createApp(testDeps()).routes.map(({ method, path }) => ({ method, path }));
}

const address = (path: string) => path.replace(":id", "anything").replace("*", "anything");

/** One text field of a JSON answer, read without trusting its shape. */
async function field({ response, name }: { response: Response; name: string }): Promise<string> {
  const body: unknown = await response.json();
  const value: unknown = body !== null && typeof body === "object" ? Reflect.get(body, name) : undefined;
  if (typeof value !== "string") throw new Error(`the answer has no text field named ${name}`);
  return value;
}

const TEMPLATE = {
  slug: "welcome",
  name: "Welcome",
  subject: "Hello {{name}}",
  source: "export default () => null;",
  variables: [{ name: "name", type: "string", required: true, sample: "Ada" }],
};

describe("the app's wiring", () => {
  test("mounts exactly the routes it should", () => {
    expect(
      mounted()
        .map(({ method, path }) => `${method} ${path}`)
        .sort(),
    ).toEqual(ROUTES);
  });

  test("every dashboard route refuses a caller with no session, and one who is not invited", async () => {
    const app = createApp(testDeps());
    const guarded = mounted().filter(({ method, path }) => path.startsWith("/api/") && !OPEN[`${method} ${path}`]);
    expect(guarded.length).toBe(20);
    for (const { method, path } of guarded) {
      const anonymous = await call(app, { method, path: address(path) });
      expect(`${method} ${path} ${anonymous.status}`).toBe(`${method} ${path} 401`);
      expect(await anonymous.json()).toMatchObject({ code: "UNAUTHORIZED" });

      const uninvited = await call(app, { method, path: address(path), bearer: SESSIONS.bob });
      expect(`${method} ${path} ${uninvited.status}`).toBe(`${method} ${path} 403`);
      expect(await uninvited.json()).toMatchObject({ code: "NOT_INVITED" });
    }
  });

  test("every public API route refuses a caller with no key, and a dashboard session is not a key", async () => {
    const app = createApp(testDeps());
    const guarded = mounted().filter(({ path }) => path.startsWith("/v1/"));
    expect(guarded.length).toBe(2);
    for (const { method, path } of guarded) {
      for (const bearer of [undefined, SESSIONS.ana]) {
        const response = await call(app, { method, path: address(path), bearer });
        expect(`${method} ${path} ${response.status}`).toBe(`${method} ${path} 401`);
        expect(await response.json()).toMatchObject({ code: "INVALID_API_KEY" });
      }
    }
  });

  test("an API key opens nothing on the dashboard", async () => {
    const deps = testDeps();
    const app = createApp(deps);
    const { secret } = createKey({ db: deps.db, name: "ci", by: ANA.email });
    const response = await call(app, { path: "/api/templates", bearer: secret });
    expect(response.status).toBe(401);
  });

  test("the health check and sign-in's two routes need nobody", async () => {
    const app = createApp(testDeps());
    expect((await call(app, { path: "/health" })).status).toBe(200);
    expect((await call(app, { path: "/api/auth/config" })).status).toBe(200);
    expect((await call(app, { method: "POST", path: "/api/auth/logout" })).status).toBe(200);
  });

  test("answers under /api and /v1 are never cached, whether they work or not", async () => {
    const app = createApp(testDeps());
    for (const path of ["/api/auth/config", "/api/me", "/api/nothing", "/v1/emails/x", "/v1/nothing"]) {
      expect(`${path} ${(await call(app, { path })).headers.get("cache-control")}`).toBe(`${path} no-store`);
    }
  });
});

describe("one journey through the whole app", () => {
  test("a template written in the dashboard is sent with a key and shows in the log", async () => {
    const deps = testDeps();
    const app = createApp(deps);

    const created = await call(app, { method: "POST", path: "/api/templates", bearer: SESSIONS.ana, body: TEMPLATE });
    expect(created.status).toBe(200);

    const issued = await call(app, { method: "POST", path: "/api/keys", bearer: SESSIONS.ana, body: { name: "ci" } });
    const secret = await field({ response: issued, name: "secret" });
    const [key] = deps.db.apiKeys.list();
    if (!key) throw new Error("the key was not stored");

    const sent = await call(app, {
      method: "POST",
      path: "/v1/emails",
      bearer: secret,
      body: { to: "Person <person@example.com>", template: "welcome", variables: { name: "Grace" } },
    });
    expect(sent.status).toBe(200);
    const id = await field({ response: sent, name: "id" });

    expect(deps.transport.sent).toHaveLength(1);
    expect(deps.transport.sent[0]).toMatchObject({
      from: "Mailer <noreply@example.com>",
      to: ["person@example.com"],
      subject: "Hello Grace",
    });
    expect(deps.renderer.calls.at(-1)?.props).toEqual({ name: "Grace" });

    const read = await call(app, { path: `/v1/emails/${id}`, bearer: secret });
    expect(await read.json()).toMatchObject({ email: { id, status: "sent" } });

    const log = await call(app, { path: "/api/emails?template=welcome", bearer: SESSIONS.ana });
    expect(await log.json()).toMatchObject({ total: 1, items: [{ id, apiKeyId: key.id, apiKeyName: "ci" }] });

    // Deleting the key ends its access and leaves the log intact.
    await call(app, { method: "DELETE", path: `/api/keys/${key.id}`, bearer: SESSIONS.ana });
    expect((await call(app, { path: `/v1/emails/${id}`, bearer: secret })).status).toBe(401);
    const after = await call(app, { path: `/api/emails/${id}`, bearer: SESSIONS.ana });
    expect(await after.json()).toMatchObject({ email: { apiKeyId: null, apiKeyName: "ci" } });
  });
});
