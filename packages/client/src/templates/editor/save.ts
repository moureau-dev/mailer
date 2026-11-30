import type { ErrorCode } from "../../api.ts";
import type { DraftProblem } from "./draft.ts";

/** The problems by the field they belong to, for the form to show beside each control. */
export function problemsByField(problems: DraftProblem[]): Record<string, string> {
  const byField: Record<string, string> = {};
  for (const problem of problems) byField[problem.field] ??= problem.message;
  return byField;
}

/** The form field a refused save belongs to, or null when it is about the request as a whole. */
export function refusedField({
  code,
  details,
}: {
  code: ErrorCode | "UNKNOWN";
  details: Record<string, unknown>;
}): string | null {
  switch (code) {
    case "SLUG_TAKEN":
      return "slug";
    case "INVALID_ADDRESS":
    case "INVALID_FROM_DOMAIN":
      return "fromAddress";
    case "UNDECLARED_PLACEHOLDER":
      return "subject";
    case "RENDER_FAILED":
    case "RENDER_TIMEOUT":
      return "source";
    case "INVALID_TEMPLATE":
      return typeof details.field === "string" ? details.field : null;
    default:
      return null;
  }
}
