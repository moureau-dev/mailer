import { Elysia } from "elysia";
import { Public } from "./handlers";
import { errorShape } from "./middlewares";
import type { ServerDeps } from "./types.ts";

/**
 * The mailer's HTTP server: the JSON API, the landing, the client and
 * `/llms.txt`. Every error leaves as `{ error, code }`, and nothing under `/api`
 * or `/v1` is cached.
 */
export function createApp(deps: ServerDeps) {
  return new Elysia()
    .onRequest(({ request, set }) => {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith("/api/") || pathname.startsWith("/v1/")) {
        set.headers["cache-control"] = "no-store";
      }
    })
    .use(errorShape())
    .use(Public.handlers(deps));
}

/** The type the client and the SDK build their typed requests from. */
export type App = ReturnType<typeof createApp>;
