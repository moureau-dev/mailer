import { Elysia, t } from "elysia";
import {
  confirmUpload,
  deleteImage,
  getImage,
  listImages,
  prepareUpload,
  updateImage,
} from "@mailer/core/mail/images";
import { bearerToken } from "@mailer/core/platform/auth";
import { MailerError, type ImageFilter } from "@mailer/core/types";
import type { SessionContext } from "../../middlewares";
import type { ServerDeps } from "../../types.ts";

/** The caller's own session id, which storage needs in order to act as them. */
function sessionOf(request: Request): string {
  const sessionId = bearerToken(request);
  if (!sessionId) throw new MailerError({ code: "UNAUTHORIZED", message: "sign in to continue" });
  return sessionId;
}

/**
 * The image gallery. An upload is two requests around the browser's own PUT to
 * storage: one to get the address to send the bytes to, one to confirm they
 * arrived.
 */
export function handlers({ deps, session }: { deps: ServerDeps; session: SessionContext }) {
  const gallery = { db: deps.db, storage: deps.storage };
  return new Elysia({ prefix: "/api/images" })
    .use(session)
    .get(
      "/",
      ({ query }) => {
        const filter: ImageFilter = {};
        if (query.search !== undefined) filter.search = query.search;
        if (query.page !== undefined) filter.page = query.page;
        if (query.pageSize !== undefined) filter.pageSize = query.pageSize;
        return listImages({ db: deps.db, filter });
      },
      {
        query: t.Object({
          search: t.Optional(t.String()),
          page: t.Optional(t.Numeric()),
          pageSize: t.Optional(t.Numeric()),
        }),
      },
    )
    .post(
      "/",
      ({ body, request, user }) =>
        prepareUpload({ deps: gallery, request: body, sessionId: sessionOf(request), user }),
      {
        body: t.Object({
          filename: t.String(),
          mimeType: t.String(),
          sizeBytes: t.Number(),
          width: t.Optional(t.Union([t.Number(), t.Null()])),
          height: t.Optional(t.Union([t.Number(), t.Null()])),
        }),
      },
    )
    .post("/:id/confirm", async ({ params, request }) => ({
      image: await confirmUpload({ deps: gallery, id: params.id, sessionId: sessionOf(request) }),
    }))
    .get("/:id", ({ params }) => getImage({ db: deps.db, id: params.id }))
    .patch("/:id", ({ params, body }) => ({ image: updateImage({ db: deps.db, id: params.id, alt: body.alt }) }), {
      body: t.Object({ alt: t.String() }),
    })
    .delete("/:id", async ({ params, request }) => {
      const { fileDeleted } = await deleteImage({ deps: gallery, id: params.id, sessionId: sessionOf(request) });
      return { ok: true as const, fileDeleted };
    });
}
