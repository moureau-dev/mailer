import { treaty } from "@elysiajs/eden";
import type { App } from "@mailer/api";

/** Every code the API can refuse a request with. */
export type MailerErrorCode =
  | "UNAUTHORIZED"
  | "NOT_INVITED"
  | "INVALID_API_KEY"
  | "VALIDATION"
  | "NOT_FOUND"
  | "TEMPLATE_NOT_FOUND"
  | "KEY_NOT_FOUND"
  | "EMAIL_NOT_FOUND"
  | "SLUG_TAKEN"
  | "INVALID_TEMPLATE"
  | "INVALID_ADDRESS"
  | "INVALID_FROM_DOMAIN"
  | "TOO_MANY_RECIPIENTS"
  | "INVALID_CONTENT"
  | "MISSING_VARIABLE"
  | "UNKNOWN_VARIABLE"
  | "INVALID_VARIABLE"
  | "UNDECLARED_PLACEHOLDER"
  | "RENDER_FAILED"
  | "RENDER_TIMEOUT"
  | "RATE_LIMITED"
  | "RELAY_REJECTED"
  | "INTERNAL"
  | "UNKNOWN";

/** A request the API refused, or one that never reached it. */
export class MailerApiError extends Error {
  readonly code: MailerErrorCode;
  /** The HTTP status, or 0 when the request never got an answer. */
  readonly status: number;
  readonly details: Record<string, string | number | boolean | null>;

  constructor(options: {
    message: string;
    code: MailerErrorCode;
    status: number;
    details?: Record<string, string | number | boolean | null>;
  }) {
    super(options.message);
    this.name = "MailerApiError";
    this.code = options.code;
    this.status = options.status;
    this.details = options.details ?? {};
  }
}

/** The SDK was given options it cannot work with. */
export class MailerConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailerConfigError";
  }
}

/** The address the SDK talks to when none is given. */
export const DEFAULT_BASE_URL = "https://mailer.moureau.dev";

/** The options for a {@link Mailer} instance. */
export interface MailerOptions {
  /** A key from the dashboard. Starts with `mlr_`. */
  apiKey: string;
  /** Defaults to {@link DEFAULT_BASE_URL}. */
  baseUrl?: string;
  /** A fetch to use in place of the global one, for tests and unusual runtimes. */
  fetch?: (input: Request | string | URL, init?: RequestInit) => Promise<Response>;
}

/** One email to send: a template with its variables, or raw content with a subject. */
export interface SendEmail {
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  from?: string;
  replyTo?: string;
  subject?: string;
  template?: string;
  variables?: Record<string, unknown>;
  html?: string;
  text?: string;
}

/** One row of the send log. */
export interface SentEmail {
  id: string;
  apiKeyId: string | null;
  apiKeyName: string | null;
  sentBy: string | null;
  templateSlug: string | null;
  fromAddress: string;
  recipients: { to: string[]; cc: string[]; bcc: string[] };
  subject: string;
  status: "sent" | "failed";
  error: string | null;
  messageId: string | null;
  createdAt: number;
}

/** Either the data or the error, never both. */
export type MailerResult<T> = { data: T; error: null } | { data: null; error: MailerApiError };

/** Sending and reading emails. */
export interface Emails {
  /** Sends one email and returns its id in the send log. */
  send(message: SendEmail): Promise<MailerResult<{ id: string }>>;
  /** One email this key sent. */
  get(id: string): Promise<MailerResult<SentEmail>>;
}

const ERROR_CODES: Record<MailerErrorCode, true> = {
  UNAUTHORIZED: true,
  NOT_INVITED: true,
  INVALID_API_KEY: true,
  VALIDATION: true,
  NOT_FOUND: true,
  TEMPLATE_NOT_FOUND: true,
  KEY_NOT_FOUND: true,
  EMAIL_NOT_FOUND: true,
  SLUG_TAKEN: true,
  INVALID_TEMPLATE: true,
  INVALID_ADDRESS: true,
  INVALID_FROM_DOMAIN: true,
  TOO_MANY_RECIPIENTS: true,
  INVALID_CONTENT: true,
  MISSING_VARIABLE: true,
  UNKNOWN_VARIABLE: true,
  INVALID_VARIABLE: true,
  UNDECLARED_PLACEHOLDER: true,
  RENDER_FAILED: true,
  RENDER_TIMEOUT: true,
  RATE_LIMITED: true,
  RELAY_REJECTED: true,
  INTERNAL: true,
  UNKNOWN: true,
};

function isErrorCode(value: string): value is MailerErrorCode {
  return Object.hasOwn(ERROR_CODES, value);
}

interface Refusal {
  error: string;
  code: MailerErrorCode;
  details?: unknown;
}

function isRefusal(value: unknown): value is Refusal {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  if (!("error" in value) || typeof value.error !== "string") return false;
  if (!("code" in value) || typeof value.code !== "string") return false;
  return isErrorCode(value.code);
}

function readDetails(value: unknown): Record<string, string | number | boolean | null> {
  const details: Record<string, string | number | boolean | null> = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return details;
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (
      item === null ||
      typeof item === "string" ||
      typeof item === "number" ||
      typeof item === "boolean"
    ) {
      details[key] = item;
    }
  }
  return details;
}

/** A fetch that rejected, kept apart from a response the server sent. */
class TransportFailure extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = "TransportFailure";
  }
}

const UNEXPECTED_BODY = "the server answered with an unexpected body";

function isSendAnswer(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  return "id" in value && typeof value.id === "string";
}

function isEmailAnswer(value: unknown): boolean {
  if (typeof value !== "object" || value === null || !("email" in value)) return false;
  const email = value.email;
  if (typeof email !== "object" || email === null) return false;
  return (
    "id" in email &&
    typeof email.id === "string" &&
    "status" in email &&
    typeof email.status === "string" &&
    "recipients" in email &&
    typeof email.recipients === "object" &&
    email.recipients !== null
  );
}

/** The parts of a treaty answer this SDK reads. */
type RawResponse<T> =
  | { data: T; error: null; status: number }
  | { data: null; error: { value: unknown }; status: number };

function failureOf({
  status,
  value,
}: {
  status: number;
  value: unknown;
}): MailerApiError {
  if (value instanceof TransportFailure) {
    return new MailerApiError({ message: value.message, code: "UNKNOWN", status: 0 });
  }
  if (isRefusal(value)) {
    return new MailerApiError({
      message: value.error,
      code: value.code,
      status,
      details: readDetails(value.details),
    });
  }
  return new MailerApiError({ message: UNEXPECTED_BODY, code: "UNKNOWN", status });
}

async function settle<T>({
  run,
  read,
}: {
  run: () => Promise<RawResponse<T>>;
  read: (data: T) => boolean;
}): Promise<MailerResult<T>> {
  let answer: RawResponse<T>;
  try {
    answer = await run();
  } catch (error) {
    return {
      data: null,
      error: new MailerApiError({
        message: error instanceof Error ? error.message : String(error),
        code: "UNKNOWN",
        status: 0,
      }),
    };
  }
  if (answer.error !== null) {
    return { data: null, error: failureOf({ status: answer.status, value: answer.error.value }) };
  }
  if (!read(answer.data)) {
    return {
      data: null,
      error: new MailerApiError({ message: UNEXPECTED_BODY, code: "UNKNOWN", status: answer.status }),
    };
  }
  return { data: answer.data, error: null };
}

function readApiKey(value: string | undefined): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new MailerConfigError("apiKey is required");
  }
  if (!value.startsWith("mlr_")) {
    throw new MailerConfigError("apiKey must start with mlr_");
  }
  return value;
}

function readBaseUrl(value: string): string {
  const baseUrl = value.endsWith("/") ? value.slice(0, -1) : value;
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new MailerConfigError("baseUrl must be an absolute http or https URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new MailerConfigError("baseUrl must be an absolute http or https URL");
  }
  return baseUrl;
}

/** Entry point for the Mailer SDK. Server-side only: an API key never belongs in a browser. */
export class Mailer {
  readonly emails: Emails;

  constructor(options: MailerOptions) {
    const apiKey = readApiKey(options.apiKey);
    const baseUrl = options.baseUrl === undefined ? DEFAULT_BASE_URL : readBaseUrl(options.baseUrl);
    const fetchImpl = options.fetch ?? globalThis.fetch;
    const fetcher: typeof fetch = async (input, init) => {
      try {
        return await fetchImpl(input, init);
      } catch (error) {
        throw new TransportFailure(error);
      }
    };
    fetcher.preconnect = () => {};
    const client = treaty<App>(baseUrl, {
      headers: { Authorization: `Bearer ${apiKey}` },
      fetcher,
    });

    this.emails = {
      send: (message: SendEmail): Promise<MailerResult<{ id: string }>> =>
        settle<{ id: string }>({
          run: () => client.v1.emails.post(message),
          read: isSendAnswer,
        }),
      get: async (id: string): Promise<MailerResult<SentEmail>> => {
        if (id === "") {
          return {
            data: null,
            error: new MailerApiError({ message: "id is required", code: "VALIDATION", status: 0 }),
          };
        }
        const result = await settle<{ email: SentEmail }>({
          run: () => client.v1.emails({ id }).get(),
          read: isEmailAnswer,
        });
        if (result.error === null) return { data: result.data.email, error: null };
        return { data: null, error: result.error };
      },
    };
  }
}
