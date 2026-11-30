import type {
  ApiKey,
  ErrorCode,
  TemplateInput,
  TemplateVariable,
  VariableType,
  VariableValues,
} from "../../api.ts";
import { parseSample, sampleText } from "./draft.ts";

/** One variable in the test dialog: what it is, and what is typed for it. */
export interface TestField {
  name: string;
  type: VariableType;
  required: boolean;
  /** The value as text: the string itself, a number, `true`/`false`, or JSON. */
  text: string;
}

/** The dialog's fields when it opens: one per variable, holding its sample. */
export function testFields(variables: TemplateVariable[]): TestField[] {
  return variables.map((variable) => ({
    name: variable.name,
    type: variable.type,
    required: variable.required,
    text: sampleText({ type: variable.type, value: variable.sample }),
  }));
}

/** A field with other text, the rest untouched. */
export function withText({ fields, name, text }: { fields: TestField[]; name: string; text: string }): TestField[] {
  return fields.map((field) => (field.name === name ? { ...field, text } : field));
}

/**
 * The values a test sends, or what is wrong with each field. An optional
 * variable left empty is not sent. A required text may be empty, since an empty
 * string is a value; any other required variable needs one.
 */
export function testValues(
  fields: TestField[],
): { ok: true; values: VariableValues } | { ok: false; problems: Record<string, string> } {
  const values: VariableValues = {};
  const problems: Record<string, string> = {};

  for (const field of fields) {
    if (field.text.trim() === "") {
      if (!field.required) continue;
      if (field.type === "string") values[field.name] = field.text;
      else problems[field.name] = "A required variable needs a value.";
      continue;
    }
    const parsed = parseSample({ type: field.type, text: field.text });
    if (parsed.ok) values[field.name] = parsed.value;
    else problems[field.name] = parsed.error;
  }

  return Object.keys(problems).length > 0 ? { ok: false, problems } : { ok: true, values };
}

const TYPE_WORDS: Record<VariableType, string> = {
  string: "Text",
  number: "Number",
  boolean: "True or false",
  json: "JSON",
};

/** The line under a field: its type, and whether it may be left out. */
export function fieldHint(field: Pick<TestField, "type" | "required">): string {
  return `${TYPE_WORDS[field.type]}, ${field.required ? "required" : "optional"}`;
}

/** The "send as" choice that means the signed-in person, with no key. */
export const NO_KEY = "";

/** Who a test may be sent as: the signed-in person first, then each key by name. */
export function senderOptions(keys: Pick<ApiKey, "id" | "name" | "prefix">[]): { value: string; label: string }[] {
  const byName = [...keys].sort((a, b) => a.name.localeCompare(b.name) || a.prefix.localeCompare(b.prefix));
  return [
    { value: NO_KEY, label: "Me, without a key" },
    ...byName.map((key) => ({ value: key.id, label: `${key.name} (${key.prefix}…)` })),
  ];
}

/** What the test route is sent. */
export interface TestBody {
  source: string;
  subject: string;
  fromAddress: string | null;
  variables: TemplateVariable[];
  values: VariableValues;
  apiKeyId?: string;
  templateId?: string;
}

/**
 * The body of a test send: the template as the editor holds it, the values, the
 * key when one is chosen, and the stored template when there is one.
 */
export function testBody({
  input,
  values,
  apiKeyId,
  templateId,
}: {
  input: Pick<TemplateInput, "source" | "subject" | "fromAddress" | "variables">;
  values: VariableValues;
  apiKeyId: string;
  /** The stored template being edited, or null for one that was never saved. */
  templateId: string | null;
}): TestBody {
  const body: TestBody = {
    source: input.source,
    subject: input.subject,
    fromAddress: input.fromAddress ?? null,
    variables: input.variables,
    values,
  };
  if (apiKeyId !== NO_KEY) body.apiKeyId = apiKeyId;
  if (templateId !== null) body.templateId = templateId;
  return body;
}

const VARIABLE_REFUSALS: Partial<Record<ErrorCode | "UNKNOWN", true>> = {
  MISSING_VARIABLE: true,
  INVALID_VARIABLE: true,
  UNKNOWN_VARIABLE: true,
};

/** The variable a refused test send is about, or null when it is about the send as a whole. */
export function refusedVariable({
  code,
  details,
}: {
  code: ErrorCode | "UNKNOWN";
  details: Record<string, unknown>;
}): string | null {
  if (!VARIABLE_REFUSALS[code]) return null;
  return typeof details.variable === "string" ? details.variable : null;
}
