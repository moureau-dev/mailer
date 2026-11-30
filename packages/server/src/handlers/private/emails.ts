import { Elysia, t } from "elysia";
import { getEmail, listEmails } from "@mailer/core/mail/history";
import type { EmailFilter } from "@mailer/core/types";
import type { SessionContext } from "../../middlewares";
import type { ServerDeps } from "../../types.ts";

const listQuery = t.Object({
  page: t.Optional(t.Numeric()),
  pageSize: t.Optional(t.Numeric()),
  status: t.Optional(t.Union([t.Literal("sent"), t.Literal("failed")])),
  template: t.Optional(t.String()),
  key: t.Optional(t.String()),
});

/** The send log: one page of rows, and one row by id. */
export function handlers({ deps, session }: { deps: ServerDeps; session: SessionContext }) {
  return new Elysia({ prefix: "/api/emails" })
    .use(session)
    .get(
      "/",
      ({ query }) => {
        const filter: EmailFilter = {};
        if (query.page !== undefined) filter.page = query.page;
        if (query.pageSize !== undefined) filter.pageSize = query.pageSize;
        if (query.status !== undefined) filter.status = query.status;
        if (query.template !== undefined) filter.templateSlug = query.template;
        if (query.key !== undefined) filter.apiKeyId = query.key;
        return listEmails({ db: deps.db, filter });
      },
      { query: listQuery },
    )
    .get("/:id", ({ params }) => ({ email: getEmail({ db: deps.db, id: params.id }) }));
}
