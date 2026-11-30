import { Elysia, t } from "elysia";
import { previewTemplate } from "@mailer/core/mail/templates";
import type { TemplateVariable } from "@mailer/core/types";
import type { SessionContext } from "../../middlewares";
import type { ServerDeps } from "../../types.ts";

const variableSchema = t.Object({
  name: t.String(),
  type: t.Union([t.Literal("string"), t.Literal("number"), t.Literal("boolean"), t.Literal("json")]),
  required: t.Boolean(),
  sample: t.Optional(t.Unknown()),
});

const renderSchema = t.Object({
  source: t.String(),
  subject: t.String(),
  variables: t.Array(variableSchema),
  values: t.Optional(t.Record(t.String(), t.Unknown())),
});

type RenderBody = typeof renderSchema.static;

function toVariables(body: RenderBody): TemplateVariable[] {
  return body.variables.map((variable) => ({
    name: variable.name,
    type: variable.type,
    required: variable.required,
    sample: variable.sample,
  }));
}

/** Rendering an unsaved template source, with its subject and its values. */
export function handlers({ deps, session }: { deps: ServerDeps; session: SessionContext }) {
  return new Elysia({ prefix: "/api" })
    .use(session)
    .post(
      "/render",
      ({ body }) =>
        previewTemplate({
          renderer: deps.renderer,
          source: body.source,
          subject: body.subject,
          variables: toVariables(body),
          ...(body.values === undefined ? {} : { values: body.values }),
        }),
      { body: renderSchema },
    );
}
