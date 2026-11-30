import { Elysia } from "elysia";
import { MailerError } from "@mailer/core/types";
import type { ServerDeps } from "../../types.ts";

/**
 * Resolves the signed-in caller once per request. No session, or one Basebox
 * rejects, is `UNAUTHORIZED`. A person who is not on the allowlist is
 * `NOT_INVITED`. Every dashboard route builds on this and reads `user`.
 */
export function sessionContext({ auth }: Pick<ServerDeps, "auth">) {
  return new Elysia({ name: "mailer.session" }).derive({ as: "scoped" }, async ({ request }) => {
    const user = await auth.userFromRequest(request);
    if (!user) {
      throw new MailerError({ code: "UNAUTHORIZED", message: "sign in to continue" });
    }
    if (!auth.isAllowed(user)) {
      throw new MailerError({ code: "NOT_INVITED", message: "this account is not on the invite list" });
    }
    return { user };
  });
}

export type SessionContext = ReturnType<typeof sessionContext>;
