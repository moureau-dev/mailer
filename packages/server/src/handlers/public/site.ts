import { Elysia } from "elysia";
import { MailerError } from "@mailer/core/types";
import { siteResponse } from "../../services/site/index.ts";
import type { ServerDeps } from "../../types.ts";

/** The landing pages and the client's single page. */
export function handlers(deps: ServerDeps) {
  const serve = async ({ request }: { request: Request }) => {
    const { pathname } = new URL(request.url);
    const response = await siteResponse({ pathname, paths: deps.paths });
    if (response === null) throw new MailerError({ code: "NOT_FOUND", message: "not found" });
    return response;
  };

  return new Elysia()
    .get("/", serve)
    .get("/not-invited", serve)
    .get("/assets/*", serve)
    .get("/app", serve)
    .get("/app/*", serve);
}
