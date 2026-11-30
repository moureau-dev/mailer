import { Elysia } from "elysia";
import type { ServerDeps } from "../../types.ts";
import * as auth from "./auth.ts";
import * as health from "./health.ts";
import * as llms from "./llms.ts";
import * as site from "./site.ts";

/** Everything that needs no caller: the health check, sign-in's two routes, llms.txt and the site's files. */
export function handlers(deps: ServerDeps) {
  return new Elysia()
    .use(health.handlers())
    .use(auth.handlers(deps))
    .use(llms.handlers(deps))
    .use(site.handlers(deps));
}
