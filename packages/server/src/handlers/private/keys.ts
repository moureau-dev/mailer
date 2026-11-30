import { Elysia, t } from "elysia";
import { createKey, deleteKey, listKeys, rotateKey } from "@mailer/core/mail/keys";
import type { SessionContext } from "../../middlewares/context/context.ts";
import type { ServerDeps } from "../../types.ts";

/**
 * The dashboard's API key routes. Every route needs a signed-in caller on the
 * allowlist, and a secret appears only in the create and rotate answers.
 */
export function handlers({ deps, session }: { deps: ServerDeps; session: SessionContext }) {
  return new Elysia({ prefix: "/api/keys" })
    .use(session)
    .get("/", () => ({ keys: listKeys({ db: deps.db }) }))
    .post("/", ({ body, user }) => createKey({ db: deps.db, name: body.name, by: user.email }), {
      body: t.Object({ name: t.String() }),
    })
    .post("/:id/rotate", ({ params }) => rotateKey({ db: deps.db, id: params.id }))
    .delete("/:id", ({ params }) => {
      deleteKey({ db: deps.db, id: params.id });
      return { ok: true as const };
    });
}
