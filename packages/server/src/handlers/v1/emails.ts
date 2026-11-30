import { Elysia, t } from "elysia";
import { getEmail } from "@mailer/core/mail/history";
import { send } from "@mailer/core/mail/send";
import type { ApiKeyContext } from "../../middlewares";
import type { ServerDeps } from "../../types.ts";

const recipientList = t.Union([t.String(), t.Array(t.String())]);

/**
 * The public send API. Every route needs a verified API key: a send goes
 * through the pipeline as that key, and a read returns only rows it sent.
 */
export function handlers({ deps, apiKey }: { deps: ServerDeps; apiKey: ApiKeyContext }) {
  return new Elysia({ prefix: "/v1/emails" })
    .use(apiKey)
    .post(
      "/",
      async ({ body, apiKey: key }) => {
        const email = await send({
          deps: {
            db: deps.db,
            renderer: deps.renderer,
            transport: deps.transport,
            from: deps.from,
            limiter: deps.limiter,
          },
          message: body,
          sender: { kind: "key", keyId: key.id, keyName: key.name },
        });
        return { id: email.id };
      },
      {
        body: t.Object({
          to: recipientList,
          cc: t.Optional(recipientList),
          bcc: t.Optional(recipientList),
          from: t.Optional(t.String()),
          replyTo: t.Optional(t.String()),
          subject: t.Optional(t.String()),
          template: t.Optional(t.String()),
          variables: t.Optional(t.Record(t.String(), t.Unknown())),
          html: t.Optional(t.String()),
          text: t.Optional(t.String()),
        }),
      },
    )
    .get("/:id", ({ params, apiKey: key }) => ({
      email: getEmail({ db: deps.db, id: params.id, apiKeyId: key.id }),
    }));
}
