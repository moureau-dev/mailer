import { describe, expect, test } from "bun:test";
import { sessionContext } from "../../middlewares";
import { ANA, call, mount, SESSIONS, testDeps } from "../../testing.ts";
import { handlers } from "./me.ts";

function setup() {
  const deps = testDeps();
  return mount(handlers({ session: sessionContext(deps) }));
}

describe("/api/me", () => {
  test("is 401 without a session", async () => {
    const response = await call(setup(), { path: "/api/me" });
    expect(response.status).toBe(401);
    expect(((await response.json()) as { code: string }).code).toBe("UNAUTHORIZED");
  });

  test("is 403 for a caller who is not invited", async () => {
    const response = await call(setup(), { path: "/api/me", bearer: SESSIONS.bob });
    expect(response.status).toBe(403);
    expect(((await response.json()) as { code: string }).code).toBe("NOT_INVITED");
  });

  test("returns only the person's id, email and name", async () => {
    const response = await call(setup(), { path: "/api/me", bearer: SESSIONS.ana });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      user: { id: ANA.id, email: ANA.email, name: ANA.name },
    });
  });
});
