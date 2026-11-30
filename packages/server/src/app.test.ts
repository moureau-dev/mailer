import { describe, expect, test } from "bun:test";
import { Elysia, t } from "elysia";
import { MailerError } from "@mailer/core/types";
import { createApp } from "./app.ts";
import { errorShape } from "./middlewares";
import { testDeps } from "./testing.ts";

const get = (app: { handle: (request: Request) => Promise<Response> }, path: string, init?: RequestInit) =>
  app.handle(new Request(`http://mailer.test${path}`, init));

describe("the app", () => {
  test("answers the health check", async () => {
    const response = await get(createApp(testDeps()), "/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  test("an unknown path is 404 with a code, and is never cached", async () => {
    const response = await get(createApp(testDeps()), "/nowhere");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not found", code: "NOT_FOUND" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  test("answers under /api and /v1 are never cached", async () => {
    expect((await get(createApp(testDeps()), "/api/nothing")).headers.get("cache-control")).toBe("no-store");
    expect((await get(createApp(testDeps()), "/v1/nothing")).headers.get("cache-control")).toBe("no-store");
  });
});

describe("the error shape", () => {
  const logged: unknown[][] = [];
  const app = new Elysia()
    .use(errorShape({ log: (...args) => logged.push(args) }))
    .get("/refused", () => {
      throw new MailerError({ code: "TEMPLATE_NOT_FOUND", message: "no template named welcome" });
    })
    .get("/detailed", () => {
      throw new MailerError({
        code: "MISSING_VARIABLE",
        message: "name is required",
        details: { variable: "name" },
      });
    })
    .get("/limited", () => {
      throw new MailerError({
        code: "RATE_LIMITED",
        message: "too many sends",
        details: { retryAfterSeconds: 17, limit: 60 },
      });
    })
    .get("/broken", () => {
      throw new Error("the database password is hunter2");
    })
    .post("/typed", ({ body }) => body, { body: t.Object({ name: t.String() }) });

  test("a refusal keeps its code, status and message", async () => {
    const response = await get(app, "/refused");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "no template named welcome", code: "TEMPLATE_NOT_FOUND" });
  });

  test("a refusal carries its details when it has some", async () => {
    const response = await get(app, "/detailed");
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      error: "name is required",
      code: "MISSING_VARIABLE",
      details: { variable: "name" },
    });
  });

  test("a rate limit refusal says when to come back", async () => {
    const response = await get(app, "/limited");
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("17");
  });

  test("an unexpected error is logged and answered without its message", async () => {
    logged.length = 0;
    const response = await get(app, "/broken");
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal error", code: "INTERNAL" });
    expect(logged).toHaveLength(1);
  });

  test("a body that fails validation is 400 with the VALIDATION code", async () => {
    const response = await get(app, "/typed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: 7 }),
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { code: string; error: string };
    expect(body.code).toBe("VALIDATION");
    expect(body.error).toContain("name");
  });

  test("a body that is not JSON is 400 with the VALIDATION code", async () => {
    const response = await get(app, "/typed", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe("VALIDATION");
  });
});
