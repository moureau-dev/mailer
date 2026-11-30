import { Elysia, t } from "elysia";
import { getKey } from "@mailer/core/mail/keys";
import { sendTest } from "@mailer/core/mail/send";
import {
  createTemplate,
  deleteTemplate,
  getTemplate,
  listTemplates,
  updateTemplate,
} from "@mailer/core/mail/templates";
import type { Sender, TemplateInput } from "@mailer/core/types";
import type { SessionContext } from "../../middlewares";
import type { ServerDeps } from "../../types.ts";
import { toVariables, variableSchema } from "./schemas.ts";

const templateInputSchema = t.Object({
  slug: t.String(),
  name: t.String(),
  subject: t.String(),
  fromAddress: t.Optional(t.Union([t.String(), t.Null()])),
  source: t.String(),
  variables: t.Array(variableSchema),
});

/** A test send carries the template as the editor holds it, so it works before the first save. */
const testSendSchema = t.Object({
  source: t.String(),
  subject: t.String(),
  fromAddress: t.Optional(t.Union([t.String(), t.Null()])),
  variables: t.Array(variableSchema),
  /** The values to render with. Left out, the samples. */
  values: t.Optional(t.Record(t.String(), t.Unknown())),
  /** Sends as this key: logged under it, and counted toward its limit. */
  apiKeyId: t.Optional(t.String()),
  /** The stored template being edited, for the log. */
  templateId: t.Optional(t.String()),
});

type TemplateBody = typeof templateInputSchema.static;

function toTemplateInput(body: TemplateBody): TemplateInput {
  return {
    slug: body.slug,
    name: body.name,
    subject: body.subject,
    ...(body.fromAddress === undefined ? {} : { fromAddress: body.fromAddress }),
    source: body.source,
    variables: toVariables(body.variables),
  };
}

/** Creating, reading, updating and deleting templates, and sending one to the caller. */
export function handlers({ deps, session }: { deps: ServerDeps; session: SessionContext }) {
  return new Elysia({ prefix: "/api/templates" })
    .use(session)
    .get("/", () => ({ templates: listTemplates({ db: deps.db }) }))
    .post(
      "/",
      async ({ body, user }) => ({
        template: await createTemplate({
          db: deps.db,
          renderer: deps.renderer,
          input: toTemplateInput(body),
          by: user.email,
          fromDomains: deps.from.domains,
        }),
      }),
      { body: templateInputSchema },
    )
    .get("/:id", ({ params: { id } }) => ({ template: getTemplate({ db: deps.db, id }) }))
    .put(
      "/:id",
      async ({ params: { id }, body, user }) => ({
        template: await updateTemplate({
          db: deps.db,
          renderer: deps.renderer,
          id,
          input: toTemplateInput(body),
          by: user.email,
          fromDomains: deps.from.domains,
        }),
      }),
      { body: templateInputSchema },
    )
    .delete("/:id", ({ params: { id } }) => {
      deleteTemplate({ db: deps.db, id });
      return { ok: true as const };
    })
    .post(
      "/test",
      async ({ body, user }) => {
        const templateSlug =
          body.templateId === undefined ? null : getTemplate({ db: deps.db, id: body.templateId }).slug;
        // The dashboard holds no key secrets. Sending as a key means what a
        // key's own send means once it is verified: its row and its limit.
        let sender: Sender = { kind: "user", email: user.email };
        if (body.apiKeyId !== undefined) {
          const key = getKey({ db: deps.db, id: body.apiKeyId });
          sender = { kind: "key", keyId: key.id, keyName: key.name, by: user.email };
        }
        const email = await sendTest({
          deps: {
            db: deps.db,
            renderer: deps.renderer,
            transport: deps.transport,
            from: deps.from,
            limiter: deps.limiter,
          },
          draft: {
            source: body.source,
            subject: body.subject,
            variables: toVariables(body.variables),
            fromAddress: body.fromAddress ?? null,
          },
          ...(body.values === undefined ? {} : { values: body.values }),
          to: user.email,
          sender,
          templateSlug,
        });
        return { email };
      },
      { body: testSendSchema },
    );
}
