import { describe, expect, test } from "bun:test";
import { createKey } from "@mailer/core/mail/keys";
import { apiKeyContext } from "../../middlewares";
import { ANA, call, mount, SESSIONS, testDeps } from "../../testing.ts";
import { handlers } from "./emails.ts";

type App = { handle: (request: Request) => Promise<Response> };

interface Answer {
  error?: string;
  code?: string;
  details?: Record<string, unknown>;
  id?: string;
  email?: Record<string, unknown>;
}

function setup() {
  const deps = testDeps();
  const app = mount(handlers({ deps, apiKey: apiKeyContext(deps) }));
  const { key, secret } = createKey({ db: deps.db, name: "ci", by: ANA.email });
  return { deps, app, key, secret };
}

function rawMessage(overrides: Record<string, unknown> = {}) {
  return { to: "ada@example.com", subject: "Hello", html: "<p>hi</p>", ...overrides };
}

function post(app: App, bearer: string | undefined, body: unknown = rawMessage()) {
  return call(app, { method: "POST", path: "/v1/emails", bearer, body });
}

function read(app: App, bearer: string | undefined, id: string) {
  return call(app, { path: `/v1/emails/${id}`, bearer });
}

async function bodyOf(response: Response): Promise<Answer> {
  return (await response.json()) as Answer;
}

function storeTemplate(deps: ReturnType<typeof testDeps>) {
  return deps.db.templates.create({
    input: {
      slug: "welcome",
      name: "Welcome",
      subject: "Hello {{name}}",
      source: "export default function Welcome({ name }) { return <p>{name}</p>; }",
      variables: [{ name: "name", type: "string", required: true, sample: "Ada" }],
    },
    by: ANA.email,
  });
}

describe("the public send API", () => {
  test("POST with no key is 401 INVALID_API_KEY", async () => {
    const { app } = setup();
    const response = await post(app, undefined);
    expect(response.status).toBe(401);
    expect((await bodyOf(response)).code).toBe("INVALID_API_KEY");
  });

  test("POST with a malformed key is 401 INVALID_API_KEY", async () => {
    const { app } = setup();
    const response = await post(app, "not-a-key");
    expect(response.status).toBe(401);
    expect((await bodyOf(response)).code).toBe("INVALID_API_KEY");
  });

  test("POST with a dashboard session is 401 INVALID_API_KEY", async () => {
    const { app } = setup();
    const response = await post(app, SESSIONS.ana);
    expect(response.status).toBe(401);
    expect((await bodyOf(response)).code).toBe("INVALID_API_KEY");
  });

  test("GET with no key is 401 INVALID_API_KEY", async () => {
    const { app } = setup();
    const response = await read(app, undefined, "anything");
    expect(response.status).toBe(401);
    expect((await bodyOf(response)).code).toBe("INVALID_API_KEY");
  });

  test("GET with a malformed key is 401 INVALID_API_KEY", async () => {
    const { app } = setup();
    const response = await read(app, "not-a-key", "anything");
    expect(response.status).toBe(401);
    expect((await bodyOf(response)).code).toBe("INVALID_API_KEY");
  });

  test("GET with a dashboard session is 401 INVALID_API_KEY", async () => {
    const { app } = setup();
    const response = await read(app, SESSIONS.ana, "anything");
    expect(response.status).toBe(401);
    expect((await bodyOf(response)).code).toBe("INVALID_API_KEY");
  });

  test("a raw HTML send reaches the relay and the log", async () => {
    const { deps, app, key, secret } = setup();
    const response = await post(app, secret);
    expect(response.status).toBe(200);

    const { id } = await bodyOf(response);
    expect(typeof id).toBe("string");

    expect(deps.transport.sent).toHaveLength(1);
    expect(deps.transport.sent[0]).toMatchObject({
      from: "Mailer <noreply@example.com>",
      to: ["ada@example.com"],
      subject: "Hello",
    });

    const row = deps.db.emails.get(String(id));
    expect(row).toMatchObject({
      apiKeyId: key.id,
      apiKeyName: "ci",
      status: "sent",
    });
  });

  test("to as an array with cc and bcc reaches the relay as three lists", async () => {
    const { deps, app, secret } = setup();
    const response = await post(
      app,
      secret,
      rawMessage({
        to: ["ada@example.com", "grace@example.com"],
        cc: "linus@example.com",
        bcc: ["ken@example.com"],
      }),
    );
    expect(response.status).toBe(200);
    expect(deps.transport.sent[0]).toMatchObject({
      to: ["ada@example.com", "grace@example.com"],
      cc: ["linus@example.com"],
      bcc: ["ken@example.com"],
    });
  });

  test("a template send renders the variables and interpolates the subject", async () => {
    const { deps, app, secret } = setup();
    const template = storeTemplate(deps);
    const response = await post(app, secret, {
      to: "ada@example.com",
      template: "welcome",
      variables: { name: "Ada" },
    });
    expect(response.status).toBe(200);

    expect(deps.renderer.calls).toHaveLength(1);
    expect(deps.renderer.calls[0]).toEqual({ source: template.source, props: { name: "Ada" } });
    expect(deps.transport.sent[0]?.subject).toBe("Hello Ada");
  });

  test("a From outside the allowed domain is 422 INVALID_FROM_DOMAIN", async () => {
    const { deps, app, secret } = setup();
    const response = await post(app, secret, rawMessage({ from: "someone@elsewhere.test" }));
    expect(response.status).toBe(422);
    expect((await bodyOf(response)).code).toBe("INVALID_FROM_DOMAIN");
    expect(deps.transport.sent).toHaveLength(0);
  });

  test("an unknown template is 404 TEMPLATE_NOT_FOUND", async () => {
    const { deps, app, secret } = setup();
    const response = await post(app, secret, { to: "ada@example.com", template: "missing" });
    expect(response.status).toBe(404);
    expect((await bodyOf(response)).code).toBe("TEMPLATE_NOT_FOUND");
    expect(deps.transport.sent).toHaveLength(0);
  });

  test("a missing required variable is 422 MISSING_VARIABLE with its name", async () => {
    const { deps, app, secret } = setup();
    storeTemplate(deps);
    const response = await post(app, secret, { to: "ada@example.com", template: "welcome" });
    expect(response.status).toBe(422);
    const body = await bodyOf(response);
    expect(body.code).toBe("MISSING_VARIABLE");
    expect(body.details?.variable).toBe("name");
    expect(deps.transport.sent).toHaveLength(0);
  });

  test("a template and raw html together are 422 INVALID_CONTENT", async () => {
    const { deps, app, secret } = setup();
    storeTemplate(deps);
    const response = await post(app, secret, {
      to: "ada@example.com",
      template: "welcome",
      html: "<p>hello</p>",
    });
    expect(response.status).toBe(422);
    expect((await bodyOf(response)).code).toBe("INVALID_CONTENT");
    expect(deps.transport.sent).toHaveLength(0);
  });

  test("a malformed address is 422 INVALID_ADDRESS", async () => {
    const { deps, app, secret } = setup();
    const response = await post(app, secret, rawMessage({ to: "not-an-address" }));
    expect(response.status).toBe(422);
    expect((await bodyOf(response)).code).toBe("INVALID_ADDRESS");
    expect(deps.transport.sent).toHaveLength(0);
  });

  test("a body with no to is 400 VALIDATION", async () => {
    const { deps, app, secret } = setup();
    const response = await post(app, secret, { subject: "Hello", html: "<p>hi</p>" });
    expect(response.status).toBe(400);
    expect((await bodyOf(response)).code).toBe("VALIDATION");
    expect(deps.transport.sent).toHaveLength(0);
  });

  test("the fourth send in a minute is 429 with retry-after, and the window reopens", async () => {
    const { deps, app, secret } = setup();
    for (let index = 0; index < 3; index += 1) {
      expect((await post(app, secret)).status).toBe(200);
    }

    const limited = await post(app, secret);
    expect(limited.status).toBe(429);
    expect((await bodyOf(limited)).code).toBe("RATE_LIMITED");
    expect(limited.headers.get("retry-after")).not.toBeNull();
    expect(deps.transport.sent).toHaveLength(3);

    deps.clock.now = 60_001;
    expect((await post(app, secret)).status).toBe(200);
    expect(deps.transport.sent).toHaveLength(4);
  });

  test("one key's limit does not affect another key", async () => {
    const { deps, app, secret } = setup();
    for (let index = 0; index < 3; index += 1) {
      expect((await post(app, secret)).status).toBe(200);
    }
    expect((await post(app, secret)).status).toBe(429);

    const other = createKey({ db: deps.db, name: "other", by: ANA.email });
    expect((await post(app, other.secret)).status).toBe(200);
    expect(deps.transport.sent).toHaveLength(4);
  });

  test("a relay refusal is 502 RELAY_REJECTED with the failed log row's id", async () => {
    const { deps, app, secret } = setup();
    deps.transport.failure = "relay said no";
    const response = await post(app, secret);
    expect(response.status).toBe(502);

    const body = await bodyOf(response);
    expect(body.code).toBe("RELAY_REJECTED");
    const emailId = body.details?.emailId;
    expect(typeof emailId).toBe("string");
    expect(deps.db.emails.get(String(emailId))?.status).toBe("failed");
  });

  test("a key reads the row it sent", async () => {
    const { deps, app, key, secret } = setup();
    const sent = await post(app, secret);
    const { id } = await bodyOf(sent);

    const response = await read(app, secret, String(id));
    expect(response.status).toBe(200);
    expect((await bodyOf(response)).email).toMatchObject({
      id,
      apiKeyId: key.id,
      apiKeyName: "ci",
      status: "sent",
    });
  });

  test("another key cannot read the row", async () => {
    const { deps, app, secret } = setup();
    const sent = await post(app, secret);
    const { id } = await bodyOf(sent);

    const other = createKey({ db: deps.db, name: "other", by: ANA.email });
    const response = await read(app, other.secret, String(id));
    expect(response.status).toBe(404);
    expect((await bodyOf(response)).code).toBe("EMAIL_NOT_FOUND");
  });

  test("an unknown id is 404 EMAIL_NOT_FOUND", async () => {
    const { app, secret } = setup();
    const response = await read(app, secret, "does-not-exist");
    expect(response.status).toBe(404);
    expect((await bodyOf(response)).code).toBe("EMAIL_NOT_FOUND");
  });

  test("neither answer carries the key's secret or a hash", async () => {
    const { app, secret } = setup();
    const sent = await post(app, secret);
    const sentText = await sent.text();
    expect(sentText).not.toContain(secret);
    expect(sentText).not.toContain('"hash"');

    const { id } = JSON.parse(sentText) as { id: string };
    const gotText = await (await read(app, secret, id)).text();
    expect(gotText).not.toContain(secret);
    expect(gotText).not.toContain('"hash"');
  });
});
