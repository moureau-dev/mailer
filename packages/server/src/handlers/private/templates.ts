import { Elysia, t } from "elysia";
import { send } from "@mailer/core/mail/send";
import {
  createTemplate,
  deleteTemplate,
  getTemplate,
  listTemplates,
  updateTemplate,
} from "@mailer/core/mail/templates";
import { sampleValues } from "@mailer/core/rules/variables";
import type { TemplateInput, TemplateVariable } from "@mailer/core/types";
import type { SessionContext } from "../../middlewares";
import type { ServerDeps } from "../../types.ts";

const variableSchema = t.Object({
  name: t.String(),
  type: t.Union([t.Literal("string"), t.Literal("number"), t.Literal("boolean"), t.Literal("json")]),
  required: t.Boolean(),
  sample: t.Optional(t.Unknown()),
});

const templateInputSchema = t.Object({
  slug: t.String(),
  name: t.String(),
  subject: t.String(),
  fromAddress: t.Optional(t.Union([t.String(), t.Null()])),
  source: t.String(),
  variables: t.Array(variableSchema),
});

const testSendSchema = t.Optional(
  t.Object({
    variables: t.Optional(t.Record(t.String(), t.Unknown())),
  }),
);

type TemplateBody = typeof templateInputSchema.static;

function toTemplateInput(body: TemplateBody): TemplateInput {
  const variables: TemplateVariable[] = body.variables.map((variable) => ({
    name: variable.name,
    type: variable.type,
    required: variable.required,
    sample: variable.sample,
  }));
  return {
    slug: body.slug,
    name: body.name,
    subject: body.subject,
    ...(body.fromAddress === undefined ? {} : { fromAddress: body.fromAddress }),
    source: body.source,
    variables,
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
      "/:id/test",
      async ({ params: { id }, body, user }) => {
        const template = getTemplate({ db: deps.db, id });
        const email = await send({
          deps: { db: deps.db, renderer: deps.renderer, transport: deps.transport, from: deps.from },
          message: {
            to: user.email,
            template: template.slug,
            variables: body?.variables ?? sampleValues(template.variables),
          },
          sender: { kind: "user", email: user.email },
        });
        return { email };
      },
      { body: testSendSchema },
    );
}
