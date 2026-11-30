import { Elysia } from "elysia";
import type { ServerDeps } from "../../types.ts";
import * as health from "./health.ts";

/** Everything that needs no caller. */
export function handlers(_deps: ServerDeps) {
  return new Elysia().use(health.handlers());
}
