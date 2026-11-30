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
