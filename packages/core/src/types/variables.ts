/** What a template variable may hold. `json` is any JSON value, for lists and objects. */
export type VariableType = "string" | "number" | "boolean" | "json";

export const VARIABLE_TYPES: readonly VariableType[] = ["string", "number", "boolean", "json"];

/** One variable a template declares. Its sample value feeds the preview. */
export interface TemplateVariable {
  name: string;
  type: VariableType;
  required: boolean;
  sample: unknown;
}

/** The values a send or a preview passes, by variable name. */
export type VariableValues = Record<string, unknown>;
