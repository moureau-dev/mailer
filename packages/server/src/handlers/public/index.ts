import { Elysia } from "elysia";
import * as health from "./health.ts";

/** Everything that needs no caller. */
export function handlers() {
  return new Elysia().use(health.handlers());
}
