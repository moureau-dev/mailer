import { treaty } from "@elysiajs/eden";
import type { App, ErrorCode, ErrorDetails } from "@mailer/api";
import { sessionId } from "./session.ts";

export type {
  ApiKey,
  Email,
  EmailStatus,
  ErrorCode,
  GalleryImage,
  ImageUsage,
  ListedImage,
  Page,
  Template,
  TemplateInput,
  TemplateSummary,
  TemplateVariable,
  VariableType,
  VariableValues,
} from "@mailer/api";

/**
 * The dashboard's typed requests, built from the server's own routes.
 * `api.templates.get()` is `GET /api/templates`, and a route that changes is a
 * compile error where it is used. The Basebox session id goes along as a bearer
 * token. Timestamps stay the numbers the types say they are.
 */
export const api = treaty<App>(typeof location === "undefined" ? "http://localhost" : location.origin, {
  parseDate: false,
  headers: () => {
    const id = sessionId();
    return id ? { authorization: `Bearer ${id}` } : {};
  },
}).api;

/** A request the server refused, with the code to branch on. */
export class ApiError extends Error {
  readonly code: ErrorCode | "UNKNOWN";
  readonly status: number;
  readonly details: ErrorDetails;

  constructor({
    message,
    code,
    status,
    details = {},
  }: {
    message: string;
    code: ErrorCode | "UNKNOWN";
    status: number;
    details?: ErrorDetails;
  }) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** Turns what Eden reports for a failed request into an `ApiError`. */
export function toApiError(error: { status: unknown; value: unknown }): ApiError {
  const status = typeof error.status === "number" ? error.status : 0;
  const value = error.value;
  if (value !== null && typeof value === "object") {
    const body = value as { error?: unknown; code?: unknown; details?: unknown };
    if (typeof body.error === "string" && typeof body.code === "string") {
      return new ApiError({
        message: body.error,
        code: body.code as ErrorCode,
        status,
        details: body.details !== null && typeof body.details === "object" ? (body.details as ErrorDetails) : {},
      });
    }
  }
  const message = typeof value === "string" && value ? value : `the request failed (${status || "no answer"})`;
  return new ApiError({ message, code: "UNKNOWN", status });
}

type Settled = { data: unknown; error: { status: unknown; value: unknown } | null };
type Success<T extends Settled> = NonNullable<Extract<T, { error: null }>["data"]>;

let onSignedOut: (error: ApiError) => void = () => undefined;

/**
 * Says what happens when any request finds the session gone (`UNAUTHORIZED`) or
 * the account off the list (`NOT_INVITED`). The app sets it once.
 */
export function onAuthFailure(handler: (error: ApiError) => void): void {
  onSignedOut = handler;
}

/** The data of a request, or an `ApiError` carrying the server's message and code. */
export async function unwrap<T extends Settled>(request: Promise<T>): Promise<Success<T>> {
  let settled: T;
  try {
    settled = await request;
  } catch {
    throw new ApiError({ message: "the server could not be reached", code: "UNKNOWN", status: 0 });
  }
  if (settled.error) {
    const error = toApiError(settled.error);
    if (error.code === "UNAUTHORIZED" || error.code === "NOT_INVITED") onSignedOut(error);
    throw error;
  }
  return settled.data as Success<T>;
}
