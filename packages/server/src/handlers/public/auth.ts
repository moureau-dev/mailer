import { Elysia } from "elysia";
import type { ServerDeps } from "../../types.ts";

/** What the browser needs to sign in, and signing out. */
export function handlers({ auth, basebox }: ServerDeps) {
  return new Elysia({ prefix: "/api/auth" })
    .get("/config", () => ({ publicKey: basebox.publicKey, baseUrl: basebox.baseUrl }))
    // Signing out must work even with a session Basebox has already rejected.
    .post("/logout", ({ request }) => {
      auth.forget(request);
      return { ok: true as const };
    });
}
