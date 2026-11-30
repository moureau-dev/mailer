import { describe, expect, test } from "bun:test";
import { Elysia } from "elysia";
import { ANA, call, mount, SESSIONS, testDeps } from "../../testing.ts";
import { sessionContext } from "./context.ts";

function app() {
  const deps = testDeps();
  const routes = new Elysia().use(sessionContext(deps)).get("/api/whoami", ({ user }) => ({ email: user.email }));
  return { deps, app: mount(routes) };
}

describe("the session context", () => {
  test("a request with no session is 401 UNAUTHORIZED", async () => {
    const response = await call(app().app, { path: "/api/whoami" });
    expect(response.status).toBe(401);
    expect(((await response.json()) as { code: string }).code).toBe("UNAUTHORIZED");
  });

  test("a session Basebox does not know is 401 UNAUTHORIZED", async () => {
    const response = await call(app().app, { path: "/api/whoami", bearer: "session-nobody" });
    expect(response.status).toBe(401);
    expect(((await response.json()) as { code: string }).code).toBe("UNAUTHORIZED");
  });

  test("a signed-in person who is not on the allowlist is 403 NOT_INVITED", async () => {
    const response = await call(app().app, { path: "/api/whoami", bearer: SESSIONS.bob });
    expect(response.status).toBe(403);
    expect(((await response.json()) as { code: string }).code).toBe("NOT_INVITED");
  });

  test("a person on the allowlist reaches the route as themselves", async () => {
    const response = await call(app().app, { path: "/api/whoami", bearer: SESSIONS.ana });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ email: ANA.email });
  });

  test("the handler does not run for a refused caller", async () => {
    const deps = testDeps();
    let ran = 0;
    const routes = new Elysia().use(sessionContext(deps)).get("/api/count", () => {
      ran += 1;
      return { ran };
    });
    await call(mount(routes), { path: "/api/count" });
    await call(mount(routes), { path: "/api/count", bearer: SESSIONS.bob });
    expect(ran).toBe(0);
  });

  test("routes mounted beside it stay open", async () => {
    const deps = testDeps();
    const guarded = new Elysia().use(sessionContext(deps)).get("/api/private", () => ({ ok: true }));
    const open = new Elysia().get("/open", () => ({ ok: true }));
    const both = mount(new Elysia().use(open).use(guarded));
    expect((await call(both, { path: "/open" })).status).toBe(200);
    expect((await call(both, { path: "/api/private" })).status).toBe(401);
  });
});
