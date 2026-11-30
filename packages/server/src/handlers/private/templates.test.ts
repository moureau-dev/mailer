import { describe, expect, test } from "bun:test";
import { createKey } from "@mailer/core/mail/keys";
import type { Email, Template, TemplateVariable } from "@mailer/core/types";
import { ANA, BOB, SESSIONS, call, mount, testDeps } from "../../testing.ts";
import { sessionContext } from "../../middlewares";
import { handlers } from "./templates.ts";

interface TemplateResponse {
  template: Template;
}

interface ListResponse {
  templates: Omit<Template, "source">[];
}

interface ErrorResponse {
  code: string;
  details?: Record<string, unknown>;
}

interface EmailResponse {
  email: Email;
}

interface App {
  handle: (request: Request) => Promise<Response>;
}

const variables: TemplateVariable[] = [{ name: "name", type: "string", required: true, sample: "Ada" }];

function templateInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    slug: "welcome",
    name: "Welcome",
    subject: "Hello {{name}}",
    source: "export default () => null;",
    variables,
    ...overrides,
  };
}

function setup() {
  const deps = testDeps();
  const app = mount(handlers({ deps, session: sessionContext(deps) }));
  return { deps, app };
}

async function bodyOf<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function create(app: App, overrides: Record<string, unknown> = {}) {
  return call(app, {
    method: "POST",
    path: "/api/templates",
    bearer: SESSIONS.ana,
    body: templateInput(overrides),
  });
}

async function createTemplate(app: App): Promise<Template> {
  const response = await create(app);
  expect(response.status).toBe(200);
  return (await bodyOf<TemplateResponse>(response)).template;
}

describe("template routes", () => {
  test("every route needs a session and an invitation", async () => {
    const { app } = setup();
    const routes = [
      { method: "GET", path: "/api/templates" },
      { method: "POST", path: "/api/templates", body: templateInput() },
      { method: "GET", path: "/api/templates/welcome" },
      { method: "PUT", path: "/api/templates/welcome", body: templateInput() },
      { method: "DELETE", path: "/api/templates/welcome" },
      { method: "POST", path: "/api/templates/welcome/test", body: {} },
    ];

    for (const route of routes) {
      const anonymous = await call(app, route);
      expect(anonymous.status).toBe(401);
      expect((await bodyOf<ErrorResponse>(anonymous)).code).toBe("UNAUTHORIZED");

      const notInvited = await call(app, { ...route, bearer: SESSIONS.bob });
      expect(notInvited.status).toBe(403);
      expect((await bodyOf<ErrorResponse>(notInvited)).code).toBe("NOT_INVITED");
    }
  });

  test("create stores the template under the caller and lists it without its source", async () => {
    const { app } = setup();

    const response = await create(app, { fromAddress: "News <NEWS@Example.com>" });
    expect(response.status).toBe(200);
    const { template } = await bodyOf<TemplateResponse>(response);

    expect(template.id).not.toBe("");
    expect(template).toMatchObject({
      slug: "welcome",
      name: "Welcome",
      subject: "Hello {{name}}",
      fromAddress: "News <news@example.com>",
      source: "export default () => null;",
      variables,
      createdBy: ANA.email,
      updatedBy: ANA.email,
    });

    const listed = await call(app, { path: "/api/templates", bearer: SESSIONS.ana });
    expect(listed.status).toBe(200);
    const { templates } = await bodyOf<ListResponse>(listed);
    expect(templates.map((entry) => entry.id)).toEqual([template.id]);
    expect("source" in templates[0]!).toBe(false);
  });

  test("create without a From address leaves it null", async () => {
    const { app } = setup();

    const template = await createTemplate(app);

    expect(template.fromAddress).toBeNull();
  });

  test("get returns the template with its source", async () => {
    const { app } = setup();
    const created = await createTemplate(app);

    const response = await call(app, { path: `/api/templates/${created.id}`, bearer: SESSIONS.ana });

    expect(response.status).toBe(200);
    expect((await bodyOf<TemplateResponse>(response)).template).toEqual(created);
  });

  test("get of an unknown template is 404", async () => {
    const { app } = setup();

    const response = await call(app, { path: "/api/templates/missing", bearer: SESSIONS.ana });

    expect(response.status).toBe(404);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("TEMPLATE_NOT_FOUND");
  });

  test("update changes the fields and records the caller", async () => {
    const { app } = setup();
    const created = await createTemplate(app);

    const response = await call(app, {
      method: "PUT",
      path: `/api/templates/${created.id}`,
      bearer: SESSIONS.ana,
      body: templateInput({
        slug: "newsletter",
        name: "Newsletter",
        subject: "Hi {{name}}",
        source: "export default function Newsletter() { return null; }",
      }),
    });

    expect(response.status).toBe(200);
    const { template } = await bodyOf<TemplateResponse>(response);
    expect(template).toMatchObject({
      id: created.id,
      slug: "newsletter",
      name: "Newsletter",
      subject: "Hi {{name}}",
      source: "export default function Newsletter() { return null; }",
      createdBy: ANA.email,
      updatedBy: ANA.email,
    });
  });

  test("update of an unknown template is 404", async () => {
    const { app } = setup();

    const response = await call(app, {
      method: "PUT",
      path: "/api/templates/missing",
      bearer: SESSIONS.ana,
      body: templateInput(),
    });

    expect(response.status).toBe(404);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("TEMPLATE_NOT_FOUND");
  });

  test("delete removes the template and a second delete is 404", async () => {
    const { app } = setup();
    const created = await createTemplate(app);

    const response = await call(app, { method: "DELETE", path: `/api/templates/${created.id}`, bearer: SESSIONS.ana });
    expect(response.status).toBe(200);
    expect(await bodyOf<{ ok: boolean }>(response)).toEqual({ ok: true });

    const gone = await call(app, { path: `/api/templates/${created.id}`, bearer: SESSIONS.ana });
    expect(gone.status).toBe(404);

    const again = await call(app, {
      method: "DELETE",
      path: `/api/templates/${created.id}`,
      bearer: SESSIONS.ana,
    });
    expect(again.status).toBe(404);
    expect((await bodyOf<ErrorResponse>(again)).code).toBe("TEMPLATE_NOT_FOUND");
  });

  test("a second template with the same slug is 409", async () => {
    const { app } = setup();
    await createTemplate(app);

    const response = await create(app, { name: "Again" });

    expect(response.status).toBe(409);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("SLUG_TAKEN");
  });

  test("create with a source the renderer refuses is 422 and stores nothing", async () => {
    const { app } = setup();

    const response = await create(app, { source: "BROKEN" });
    expect(response.status).toBe(422);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("RENDER_FAILED");

    const listed = await call(app, { path: "/api/templates", bearer: SESSIONS.ana });
    expect((await bodyOf<ListResponse>(listed)).templates).toEqual([]);
  });

  test("update with a source the renderer refuses is 422 and changes nothing", async () => {
    const { app } = setup();
    const created = await createTemplate(app);

    const response = await call(app, {
      method: "PUT",
      path: `/api/templates/${created.id}`,
      bearer: SESSIONS.ana,
      body: templateInput({ name: "Broken", source: "BROKEN" }),
    });
    expect(response.status).toBe(422);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("RENDER_FAILED");

    const stored = await call(app, { path: `/api/templates/${created.id}`, bearer: SESSIONS.ana });
    expect((await bodyOf<TemplateResponse>(stored)).template).toEqual(created);
  });

  test("an invalid slug is 422 with the field", async () => {
    const { app } = setup();

    const response = await create(app, { slug: "Bad Slug" });

    expect(response.status).toBe(422);
    const body = await bodyOf<ErrorResponse>(response);
    expect(body.code).toBe("INVALID_TEMPLATE");
    expect(body.details?.field).toBe("slug");
  });

  test("a From outside the configured domains is 422", async () => {
    const { app } = setup();

    const response = await create(app, { fromAddress: "noreply@other.com" });

    expect(response.status).toBe(422);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("INVALID_FROM_DOMAIN");
  });

  test("a subject naming an undeclared variable is 422", async () => {
    const { app } = setup();

    const response = await create(app, { subject: "Hello {{missing}}" });

    expect(response.status).toBe(422);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("UNDECLARED_PLACEHOLDER");
  });

  test("a body without a source is 400", async () => {
    const { app } = setup();

    const response = await create(app, { source: undefined });

    expect(response.status).toBe(400);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("VALIDATION");
  });

  test("a variable with an unknown type is 400", async () => {
    const { app } = setup();

    const response = await create(app, {
      variables: [{ name: "when", type: "date", required: true, sample: "today" }],
    });

    expect(response.status).toBe(400);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("VALIDATION");
  });
});

describe("template test sends", () => {
  test("sends to the caller with the sample values and logs who sent it", async () => {
    const { deps, app } = setup();
    const created = await createTemplate(app);

    const response = await call(app, {
      method: "POST",
      path: `/api/templates/${created.id}/test`,
      bearer: SESSIONS.ana,
    });

    expect(response.status).toBe(200);
    const { email } = await bodyOf<EmailResponse>(response);
    expect(email.sentBy).toBe(ANA.email);
    expect(email.templateSlug).toBe("welcome");

    expect(deps.transport.sent).toHaveLength(1);
    expect(deps.transport.sent[0]?.to).toEqual([ANA.email]);
    expect(deps.transport.sent[0]?.subject).toBe("Hello Ada");

    const render = deps.renderer.calls.at(-1);
    expect(render?.props).toEqual({ name: "Ada" });
  });

  test("sends the values the body gives", async () => {
    const { deps, app } = setup();
    const created = await createTemplate(app);

    const response = await call(app, {
      method: "POST",
      path: `/api/templates/${created.id}/test`,
      bearer: SESSIONS.ana,
      body: { variables: { name: "Grace" } },
    });

    expect(response.status).toBe(200);
    expect(deps.transport.sent[0]?.subject).toBe("Hello Grace");

    const render = deps.renderer.calls.at(-1);
    expect(render?.props).toEqual({ name: "Grace" });
  });

  test("a missing required variable is 422 and sends nothing", async () => {
    const { deps, app } = setup();
    const created = await createTemplate(app);

    const response = await call(app, {
      method: "POST",
      path: `/api/templates/${created.id}/test`,
      bearer: SESSIONS.ana,
      body: { variables: {} },
    });

    expect(response.status).toBe(422);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("MISSING_VARIABLE");
    expect(deps.transport.sent).toEqual([]);
  });

  test("a test send of an unknown template is 404", async () => {
    const { deps, app } = setup();

    const response = await call(app, {
      method: "POST",
      path: "/api/templates/missing/test",
      bearer: SESSIONS.ana,
      body: {},
    });

    expect(response.status).toBe(404);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("TEMPLATE_NOT_FOUND");
    expect(deps.transport.sent).toEqual([]);
  });

  test("a test send as an API key is logged under the key and the caller", async () => {
    const { deps, app } = setup();
    const created = await createTemplate(app);
    const { key } = createKey({ db: deps.db, name: "billing", by: ANA.email });

    const response = await call(app, {
      method: "POST",
      path: `/api/templates/${created.id}/test`,
      bearer: SESSIONS.ana,
      body: { apiKeyId: key.id },
    });

    expect(response.status).toBe(200);
    const { email } = await bodyOf<EmailResponse>(response);
    expect(email).toMatchObject({ apiKeyId: key.id, apiKeyName: "billing", sentBy: ANA.email });
    expect(deps.transport.sent[0]?.to).toEqual([ANA.email]);
    // The key was not presented, so it does not count as used.
    expect(deps.db.apiKeys.get(key.id)?.lastUsedAt).toBeNull();
  });

  test("a test send as a key counts toward that key's limit, and one without a key never does", async () => {
    const { deps, app } = setup();
    const created = await createTemplate(app);
    const { key } = createKey({ db: deps.db, name: "billing", by: ANA.email });
    const sendAs = (body: Record<string, unknown>) =>
      call(app, { method: "POST", path: `/api/templates/${created.id}/test`, bearer: SESSIONS.ana, body });

    // The test server allows three sends a minute.
    for (let attempt = 0; attempt < 3; attempt += 1) expect((await sendAs({ apiKeyId: key.id })).status).toBe(200);
    const limited = await sendAs({ apiKeyId: key.id });
    expect(limited.status).toBe(429);
    expect((await bodyOf<ErrorResponse>(limited)).code).toBe("RATE_LIMITED");

    expect((await sendAs({})).status).toBe(200);
    expect(deps.transport.sent).toHaveLength(4);
  });

  test("a test send as an unknown key is 404 and sends nothing", async () => {
    const { deps, app } = setup();
    const created = await createTemplate(app);

    const response = await call(app, {
      method: "POST",
      path: `/api/templates/${created.id}/test`,
      bearer: SESSIONS.ana,
      body: { apiKeyId: "missing" },
    });

    expect(response.status).toBe(404);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("KEY_NOT_FOUND");
    expect(deps.transport.sent).toEqual([]);
  });
});
