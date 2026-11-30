import { Elysia } from "elysia";
import { Public } from "./handlers";
import { errorShape } from "./middlewares";

/**
 * The mailer's HTTP API. Every error leaves as `{ error, code }`, and nothing
 * under `/api` or `/v1` is cached.
 */
export function createApp() {
  return new Elysia()
    .onRequest(({ request, set }) => {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith("/api/") || pathname.startsWith("/v1/")) {
        set.headers["cache-control"] = "no-store";
      }
    })
    .use(errorShape())
    .use(Public.handlers());
}

/** The type the client and the SDK build their typed requests from. */
export type App = ReturnType<typeof createApp>;
