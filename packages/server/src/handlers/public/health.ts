import { Elysia } from "elysia";

/** Whether the server is up, for the platform's health checks. */
export function handlers() {
  return new Elysia().get("/health", () => ({ ok: true as const }));
}
