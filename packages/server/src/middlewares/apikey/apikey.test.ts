import { describe, expect, test } from "bun:test";
import { Elysia } from "elysia";
import { createKey, deleteKey, generateSecret, rotateKey } from "@mailer/core/mail/keys";
import { call, mount, SESSIONS, testDeps } from "../../testing.ts";
import { apiKeyContext } from "./apikey.ts";

function setup() {
  const deps = testDeps();
  const routes = new Elysia().use(apiKeyContext(deps)).get("/v1/whoami", ({ apiKey }) => apiKey);
  return { deps, app: mount(routes) };
}

describe("the API key context", () => {
  test("a request with no key is 401 INVALID_API_KEY", async () => {
    const response = await call(setup().app, { path: "/v1/whoami" });
    expect(response.status).toBe(401);
    expect(((await response.json()) as { code: string }).code).toBe("INVALID_API_KEY");
  });

  test("a well-formed key that was never issued is refused", async () => {
    const response = await call(setup().app, { path: "/v1/whoami", bearer: generateSecret() });
    expect(response.status).toBe(401);
  });

  test("a dashboard session is not an API key", async () => {
    const response = await call(setup().app, { path: "/v1/whoami", bearer: SESSIONS.ana });
    expect(response.status).toBe(401);
  });

  test("an issued key reaches the route, and the route never sees its hash", async () => {
    const { deps, app } = setup();
    const { key, secret } = createKey({ db: deps.db, name: "ci", by: "ana@example.com" });
    const response = await call(app, { path: "/v1/whoami", bearer: secret });
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.id).toBe(key.id);
    expect(body.name).toBe("ci");
    expect("hash" in body).toBe(false);
  });

  test("a rotated key stops working and its replacement works", async () => {
    const { deps, app } = setup();
    const { key, secret } = createKey({ db: deps.db, name: "ci", by: "ana@example.com" });
    const rotated = rotateKey({ db: deps.db, id: key.id });
    expect((await call(app, { path: "/v1/whoami", bearer: secret })).status).toBe(401);
    expect((await call(app, { path: "/v1/whoami", bearer: rotated.secret })).status).toBe(200);
  });

  test("a deleted key stops working", async () => {
    const { deps, app } = setup();
    const { key, secret } = createKey({ db: deps.db, name: "ci", by: "ana@example.com" });
    deleteKey({ db: deps.db, id: key.id });
    expect((await call(app, { path: "/v1/whoami", bearer: secret })).status).toBe(401);
  });

  test("every refusal reads the same, so a caller learns nothing from it", async () => {
    const { deps, app } = setup();
    const { key, secret } = createKey({ db: deps.db, name: "ci", by: "ana@example.com" });
    deleteKey({ db: deps.db, id: key.id });
    const bodies = await Promise.all(
      [undefined, "not-a-key", generateSecret(), secret].map(async (bearer) =>
        (await call(app, { path: "/v1/whoami", bearer })).text(),
      ),
    );
    expect(new Set(bodies).size).toBe(1);
  });
});
