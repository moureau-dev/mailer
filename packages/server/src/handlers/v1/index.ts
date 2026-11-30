import { Elysia } from "elysia";
import type { ApiKeyContext } from "../../middlewares";
import type { ServerDeps } from "../../types.ts";
import * as emails from "./emails.ts";

/** The public API, each route behind an API key. */
export function handlers({ deps, apiKey }: { deps: ServerDeps; apiKey: ApiKeyContext }) {
  return new Elysia().use(emails.handlers({ deps, apiKey }));
}
