import { describe, expect, test } from "bun:test";
import { listTemplates } from "@mailer/core/mail/templates";
import type { TemplateVariable } from "@mailer/core/types";
import { SESSIONS, call, mount, testDeps } from "../../testing.ts";
import { sessionContext } from "../../middlewares";
import { handlers } from "./render.ts";

interface RenderResponse {
  html: string;
  text: string;
  subject: string;
}

interface ErrorResponse {
  code: string;
}

interface App {
  handle: (request: Request) => Promise<Response>;
}

const variables: TemplateVariable[] = [{ name: "name", type: "string", required: true, sample: "Ada" }];

function renderInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    source: "export default () => null;",
    subject: "Hello {{name}}",
    variables,
    ...overrides,
  };
}

function setup() {
  const deps = testDeps();
  const app = mount(handlers({ deps, session: sessionContext(deps) }));
  return { deps, app };
}

async function render(app: App, overrides: Record<string, unknown> = {}) {
  return call(app, {
    method: "POST",
    path: "/api/render",
    bearer: SESSIONS.ana,
    body: renderInput(overrides),
  });
}

async function bodyOf<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

describe("render route", () => {
  test("needs a session and an invitation", async () => {
    const { app } = setup();

    const anonymous = await call(app, { method: "POST", path: "/api/render", body: renderInput() });
    expect(anonymous.status).toBe(401);
    expect((await bodyOf<ErrorResponse>(anonymous)).code).toBe("UNAUTHORIZED");

    const notInvited = await call(app, {
      method: "POST",
      path: "/api/render",
      bearer: SESSIONS.bob,
      body: renderInput(),
    });
    expect(notInvited.status).toBe(403);
    expect((await bodyOf<ErrorResponse>(notInvited)).code).toBe("NOT_INVITED");
  });

  test("renders with the sample values when none are given", async () => {
    const { deps, app } = setup();

    const response = await render(app);

    expect(response.status).toBe(200);
    expect(await bodyOf<RenderResponse>(response)).toEqual({
      html: '<p>{"name":"Ada"}</p>',
      text: '{"name":"Ada"}',
      subject: "Hello Ada",
    });
    expect(deps.renderer.calls[0]?.props).toEqual({ name: "Ada" });
  });

  test("renders with the values it is given", async () => {
    const { deps, app } = setup();

    const response = await render(app, { values: { name: "Grace" } });

    expect(response.status).toBe(200);
    expect((await bodyOf<RenderResponse>(response)).subject).toBe("Hello Grace");
    expect(deps.renderer.calls[0]?.props).toEqual({ name: "Grace" });
  });

  test("stores nothing", async () => {
    const { deps, app } = setup();

    await render(app);

    expect(listTemplates({ db: deps.db })).toEqual([]);
  });

  test("a source the renderer refuses is 422", async () => {
    const { app } = setup();

    const response = await render(app, { source: "BROKEN" });

    expect(response.status).toBe(422);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("RENDER_FAILED");
  });

  test("a body without a source is 400", async () => {
    const { app } = setup();

    const response = await render(app, { source: undefined });

    expect(response.status).toBe(400);
    expect((await bodyOf<ErrorResponse>(response)).code).toBe("VALIDATION");
  });
});
