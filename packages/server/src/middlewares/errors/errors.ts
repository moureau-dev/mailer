import { Elysia } from "elysia";
import { ERROR_STATUS, MailerError, type ErrorCode, type ErrorDetails } from "@mailer/core/types";

/** What every refusal leaves the server as. */
export interface ErrorBody {
  error: string;
  code: ErrorCode;
  details?: ErrorDetails;
}

/** The first readable message out of a validation failure. */
function validationMessage(error: { all?: { path?: string; summary?: string; message?: string }[] }): string {
  const first = error.all?.[0];
  const where = first?.path ? first.path.replace(/^\//, "") : "";
  const what = first?.summary ?? first?.message ?? "the request was not valid";
  return where ? `${where}: ${what}` : what;
}

/** The body for a refusal, with its details only when there are some. */
export function errorBody(error: MailerError): ErrorBody {
  const body: ErrorBody = { error: error.message, code: error.code };
  if (Object.keys(error.details).length > 0) body.details = error.details;
  return body;
}

/**
 * Makes every error leave as `{ error, code }`. A `MailerError` keeps its code,
 * its status and its details. Anything unexpected is logged and answered as
 * `INTERNAL` without its message, so nothing private reaches a caller.
 */
export function errorShape({ log = console.error }: { log?: (...args: unknown[]) => void } = {}) {
  return new Elysia({ name: "mailer.errors" }).onError({ as: "global" }, ({ code, error, set }): ErrorBody => {
    if (error instanceof MailerError) {
      set.status = error.status;
      const retryAfter = error.details.retryAfterSeconds;
      if (error.code === "RATE_LIMITED" && typeof retryAfter === "number") {
        set.headers["retry-after"] = String(retryAfter);
      }
      return errorBody(error);
    }
    if (code === "VALIDATION") {
      set.status = ERROR_STATUS.VALIDATION;
      return { error: validationMessage(error), code: "VALIDATION" };
    }
    if (code === "PARSE") {
      set.status = ERROR_STATUS.VALIDATION;
      return { error: "expected a JSON body", code: "VALIDATION" };
    }
    if (code === "NOT_FOUND") {
      set.status = ERROR_STATUS.NOT_FOUND;
      // A proxy in front must not keep a miss, or a path that exists after the
      // next deploy would stay missing there.
      set.headers["cache-control"] = "no-store";
      return { error: "not found", code: "NOT_FOUND" };
    }
    log("unexpected error", error);
    set.status = ERROR_STATUS.INTERNAL;
    return { error: "internal error", code: "INTERNAL" };
  });
}
