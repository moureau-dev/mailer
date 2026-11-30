import { Elysia, t } from "elysia";
import { previewTemplate } from "@mailer/core/mail/templates";
import type { SessionContext } from "../../middlewares";
import type { ServerDeps } from "../../types.ts";
import { toVariables, variableSchema } from "./schemas.ts";

const renderSchema = t.Object({
  source: t.String(),
  subject: t.String(),
  variables: t.Array(variableSchema),
  values: t.Optional(t.Record(t.String(), t.Unknown())),
});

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
          variables: toVariables(body.variables),
          ...(body.values === undefined ? {} : { values: body.values }),
        }),
      { body: renderSchema },
    );
}
