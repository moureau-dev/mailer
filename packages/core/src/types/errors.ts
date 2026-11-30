/**
 * Every refusal the mailer can answer with, and the HTTP status that goes with
 * it. The server sends `{ error, code }`; the SDK and the client branch on `code`.
 */
export const ERROR_STATUS = {
  UNAUTHORIZED: 401,
  NOT_INVITED: 403,
  INVALID_API_KEY: 401,
  VALIDATION: 400,
  NOT_FOUND: 404,
  TEMPLATE_NOT_FOUND: 404,
  KEY_NOT_FOUND: 404,
  EMAIL_NOT_FOUND: 404,
  IMAGE_NOT_FOUND: 404,
  SLUG_TAKEN: 409,
  UPLOAD_INCOMPLETE: 409,
  INVALID_TEMPLATE: 422,
  INVALID_ADDRESS: 422,
  INVALID_FROM_DOMAIN: 422,
  TOO_MANY_RECIPIENTS: 422,
  INVALID_CONTENT: 422,
  MISSING_VARIABLE: 422,
  UNKNOWN_VARIABLE: 422,
  INVALID_VARIABLE: 422,
  UNDECLARED_PLACEHOLDER: 422,
  RENDER_FAILED: 422,
  RENDER_TIMEOUT: 422,
  INVALID_IMAGE: 422,
  RATE_LIMITED: 429,
  RELAY_REJECTED: 502,
  STORAGE_FAILED: 502,
  INTERNAL: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** Extra facts about a refusal, such as the variable at fault or the seconds to wait. */
export type ErrorDetails = Record<string, string | number | boolean | null>;

/** A refusal with a code a caller can branch on. */
export class MailerError extends Error {
  readonly code: ErrorCode;
  readonly details: ErrorDetails;

  constructor({
    code,
    message,
    details = {},
  }: {
    code: ErrorCode;
    message: string;
    details?: ErrorDetails;
  }) {
    super(message);
    this.name = "MailerError";
    this.code = code;
    this.details = details;
  }

  /** The HTTP status this refusal leaves the server with. */
  get status(): number {
    return ERROR_STATUS[this.code];
  }
}

/** Whether a thrown value is a refusal, optionally one with a given code. */
export function isMailerError(value: unknown, code?: ErrorCode): value is MailerError {
  return value instanceof MailerError && (code === undefined || value.code === code);
}
