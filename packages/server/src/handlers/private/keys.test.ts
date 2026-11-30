import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { verifyKey } from "@mailer/core/mail/keys";
import { Db, temporaryDatabasePath } from "@mailer/core/platform/db";
import type { ApiKey, IssuedApiKey } from "@mailer/core/types";
import { sessionContext } from "../../middlewares/context/context.ts";
import { ANA, call, mount, SESSIONS, testDeps } from "../../testing.ts";
import { handlers } from "./keys.ts";

type App = Parameters<typeof call>[0];

function setup() {
  const path = temporaryDatabasePath();
  const db = new Db(path);
  const deps = testDeps({ db });
  const app = mount(handlers({ deps, session: sessionContext(deps) }));
  return { deps, app, path };
}

async function issue(app: App, name = "billing"): Promise<IssuedApiKey> {
  const response = await call(app, {
    method: "POST",
    path: "/api/keys",
    bearer: SESSIONS.ana,
    body: { name },
  });
  expect(response.status).toBe(200);
  return (await response.json()) as IssuedApiKey;
}

const guarded = [
  { method: "GET", path: "/api/keys" },
  { method: "POST", path: "/api/keys", body: { name: "billing" } },
  { method: "POST", path: "/api/keys/missing/rotate" },
  { method: "DELETE", path: "/api/keys/missing" },
];

describe("the API key routes without a caller", () => {
  for (const route of guarded) {
    test(`${route.method} ${route.path} with no session is 401 UNAUTHORIZED`, async () => {
      const response = await call(setup().app, route);
      expect(response.status).toBe(401);
      const body = (await response.json()) as { code: string };
      expect(body.code).toBe("UNAUTHORIZED");
    });

    test(`${route.method} ${route.path} for an uninvited caller is 403 NOT_INVITED`, async () => {
      const response = await call(setup().app, { ...route, bearer: SESSIONS.bob });
      expect(response.status).toBe(403);
      const body = (await response.json()) as { code: string };
      expect(body.code).toBe("NOT_INVITED");
    });
  }
});

describe("creating an API key", () => {
  test("the key is named as asked and created by the caller, and its secret verifies", async () => {
    const { deps, app } = setup();
    const issued = await issue(app, "  billing  ");

    expect(issued.key.name).toBe("billing");
    expect(issued.key.createdBy).toBe(ANA.email);
    expect(verifyKey({ db: deps.db, secret: issued.secret })?.id).toBe(issued.key.id);
    expect("hash" in issued.key).toBe(false);
  });

  test("an empty name is 400 VALIDATION", async () => {
    const response = await call(setup().app, {
      method: "POST",
      path: "/api/keys",
      bearer: SESSIONS.ana,
      body: { name: "   " },
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { code: string };
    expect(body.code).toBe("VALIDATION");
  });

  test("a name of 65 characters is 400 VALIDATION", async () => {
    const response = await call(setup().app, {
      method: "POST",
      path: "/api/keys",
      bearer: SESSIONS.ana,
      body: { name: "a".repeat(65) },
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { code: string };
    expect(body.code).toBe("VALIDATION");
  });

  test("a body with no name is 400 VALIDATION", async () => {
    const response = await call(setup().app, {
      method: "POST",
      path: "/api/keys",
      bearer: SESSIONS.ana,
      body: {},
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { code: string };
    expect(body.code).toBe("VALIDATION");
  });
});

describe("listing API keys", () => {
  test("the keys come back newest first", async () => {
    const { app, path } = setup();
    const older = await issue(app, "alpha");
    const newer = await issue(app, "zeta");

    const raw = new Database(path);
    raw.query("UPDATE api_keys SET created_at = ? WHERE id = ?").run(100, older.key.id);
    raw.query("UPDATE api_keys SET created_at = ? WHERE id = ?").run(200, newer.key.id);
    raw.close();

    const response = await call(app, { path: "/api/keys", bearer: SESSIONS.ana });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { keys: ApiKey[] };
    expect(body.keys.map((key) => key.id)).toEqual([newer.key.id, older.key.id]);
  });

  test("the list carries neither an issued secret nor the word hash", async () => {
    const { app } = setup();
    const first = await issue(app, "first");
    const second = await issue(app, "second");

    const response = await call(app, { path: "/api/keys", bearer: SESSIONS.ana });
    const text = await response.text();
    expect(text).not.toContain(first.secret);
    expect(text).not.toContain(second.secret);
    expect(text).not.toContain("hash");

    const body = JSON.parse(text) as { keys: ApiKey[] };
    expect(body.keys).toHaveLength(2);
  });
});

describe("an answer never carries a hash", () => {
  test("no answer of any route has a hash key", async () => {
    const { app } = setup();
    const issued = await issue(app, "billing");
    const id = issued.key.id;

    const answers = [
      await (await call(app, { path: "/api/keys", bearer: SESSIONS.ana })).text(),
      await (
        await call(app, {
          method: "POST",
          path: "/api/keys",
          bearer: SESSIONS.ana,
          body: { name: "second" },
        })
      ).text(),
      await (
        await call(app, { method: "POST", path: `/api/keys/${id}/rotate`, bearer: SESSIONS.ana })
      ).text(),
      await (await call(app, { method: "DELETE", path: `/api/keys/${id}`, bearer: SESSIONS.ana })).text(),
    ];

    for (const text of answers) {
      expect(text).not.toContain('"hash"');
    }
  });
});

describe("rotating an API key", () => {
  test("the key keeps its id, gets a new secret, and the old secret stops verifying", async () => {
    const { deps, app } = setup();
    const issued = await issue(app, "billing");

    const response = await call(app, {
      method: "POST",
      path: `/api/keys/${issued.key.id}/rotate`,
      bearer: SESSIONS.ana,
    });
    expect(response.status).toBe(200);
    const rotated = (await response.json()) as IssuedApiKey;

    expect(rotated.key.id).toBe(issued.key.id);
    expect(rotated.secret).not.toBe(issued.secret);
    expect(verifyKey({ db: deps.db, secret: issued.secret })).toBeNull();
    expect(verifyKey({ db: deps.db, secret: rotated.secret })?.id).toBe(issued.key.id);
  });

  test("an unknown id is 404 KEY_NOT_FOUND", async () => {
    const response = await call(setup().app, {
      method: "POST",
      path: "/api/keys/missing/rotate",
      bearer: SESSIONS.ana,
    });
    expect(response.status).toBe(404);
    const body = (await response.json()) as { code: string };
    expect(body.code).toBe("KEY_NOT_FOUND");
  });
});

describe("deleting an API key", () => {
  test("the key is gone and its secret stops verifying", async () => {
    const { deps, app } = setup();
    const issued = await issue(app, "billing");

    const response = await call(app, {
      method: "DELETE",
      path: `/api/keys/${issued.key.id}`,
      bearer: SESSIONS.ana,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(verifyKey({ db: deps.db, secret: issued.secret })).toBeNull();
  });

  test("deleting the same key again is 404 KEY_NOT_FOUND", async () => {
    const { app } = setup();
    const issued = await issue(app, "billing");
    const path = `/api/keys/${issued.key.id}`;

    expect((await call(app, { method: "DELETE", path, bearer: SESSIONS.ana })).status).toBe(200);

    const response = await call(app, { method: "DELETE", path, bearer: SESSIONS.ana });
    expect(response.status).toBe(404);
    const body = (await response.json()) as { code: string };
    expect(body.code).toBe("KEY_NOT_FOUND");
  });
});
