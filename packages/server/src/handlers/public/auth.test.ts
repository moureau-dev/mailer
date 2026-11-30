import { describe, expect, test } from "bun:test";
import { hashSession } from "@mailer/core/platform/auth";
import { call, mount, SESSIONS, testDeps } from "../../testing.ts";
import { handlers } from "./auth.ts";

function setup(overrides: Parameters<typeof testDeps>[0] = {}) {
  const deps = testDeps(overrides);
  return { deps, app: mount(handlers(deps)) };
}

describe("the public auth routes", () => {
  test("the config needs no session and returns exactly the two Basebox fields", async () => {
    const { deps, app } = setup();
    const response = await call(app, { path: "/api/auth/config" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      publicKey: deps.basebox.publicKey,
      baseUrl: deps.basebox.baseUrl,
    });
  });

  test("the config returns the Basebox URL when one is set", async () => {
    const { app } = setup({ basebox: { publicKey: "bb_anon_x", baseUrl: "https://bb.example.com" } });
    const response = await call(app, { path: "/api/auth/config" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      publicKey: "bb_anon_x",
      baseUrl: "https://bb.example.com",
    });
  });

  test("logout forgets the caller's session and answers ok", async () => {
    const { deps, app } = setup();
    await deps.auth.resolve(SESSIONS.ana);
    const tokenHash = hashSession(SESSIONS.ana);
    expect(deps.db.sessions.get(tokenHash)).not.toBeNull();

    const response = await call(app, {
      method: "POST",
      path: "/api/auth/logout",
      bearer: SESSIONS.ana,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(deps.db.sessions.get(tokenHash)).toBeNull();
  });

  test("logout with no token is 200", async () => {
    const { app } = setup();
    const response = await call(app, { method: "POST", path: "/api/auth/logout" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  test("logout with an unknown session id is 200", async () => {
    const { app } = setup();
    const response = await call(app, {
      method: "POST",
      path: "/api/auth/logout",
      bearer: "session-nobody",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });
});
