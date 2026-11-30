import { Elysia } from "elysia";
import { verifyKey } from "@mailer/core/mail/keys";
import { bearerToken } from "@mailer/core/platform/auth";
import { MailerError } from "@mailer/core/types";
import type { ServerDeps } from "../../types.ts";

/**
 * Resolves the API key a request carries as its bearer token. A missing,
 * malformed, rotated or deleted key is `INVALID_API_KEY`, with one message for
 * all four. Every `/v1` route builds on this and reads `apiKey`.
 */
export function apiKeyContext({ db }: Pick<ServerDeps, "db">) {
  return new Elysia({ name: "mailer.apikey" }).derive({ as: "scoped" }, ({ request }) => {
    const secret = bearerToken(request);
    const apiKey = secret ? verifyKey({ db, secret }) : null;
    if (!apiKey) {
      throw new MailerError({ code: "INVALID_API_KEY", message: "a valid API key is required" });
    }
    return { apiKey };
  });
}

export type ApiKeyContext = ReturnType<typeof apiKeyContext>;
