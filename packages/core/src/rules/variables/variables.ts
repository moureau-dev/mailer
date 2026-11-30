import {
  MailerError,
  VARIABLE_TYPES,
  type TemplateVariable,
  type VariableType,
  type VariableValues,
} from "../../types";

const NAME = "[A-Za-z_][A-Za-z0-9_]*";
const NAME_PATTERN = new RegExp(`^${NAME}$`);
const PLACEHOLDER_SOURCE = `\\{\\{\\s*(${NAME})\\s*\\}\\}`;

function isJsonValue(value: unknown, seen = new Set<object>()): boolean {
  if (value === null) return true;
  if (typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object") return false;
  if (seen.has(value)) return false;

  seen.add(value);
  const prototype = Object.getPrototypeOf(value);
  const plain = prototype === Object.prototype || prototype === null;
  const fits =
    Array.isArray(value)
      ? value.every((item) => isJsonValue(item, seen))
      : plain && Object.values(value).every((item) => isJsonValue(item, seen));
  seen.delete(value);
  return fits;
}

function fitsType(value: unknown, type: VariableType): boolean {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "json":
      return isJsonValue(value);
  }
}

/** Refuses a list of declared variables that is not usable. */
export function validateDeclarations(variables: TemplateVariable[]): void {
  const seen = new Set<string>();
  for (const variable of variables) {
    const { name } = variable;

    if (!NAME_PATTERN.test(name)) {
      throw new MailerError({
        code: "INVALID_TEMPLATE",
        message: `variable "${name}" has an invalid name`,
        details: { variable: name },
      });
    }

    if (seen.has(name)) {
      throw new MailerError({
        code: "INVALID_TEMPLATE",
        message: `variable "${name}" is declared twice`,
        details: { variable: name },
      });
    }
    seen.add(name);

    if (!VARIABLE_TYPES.includes(variable.type)) {
      throw new MailerError({
        code: "INVALID_TEMPLATE",
        message: `variable "${name}" has an unknown type`,
        details: { variable: name },
      });
    }

    if (typeof variable.required !== "boolean") {
      throw new MailerError({
        code: "INVALID_TEMPLATE",
        message: `variable "${name}" must say whether it is required`,
        details: { variable: name },
      });
    }

    const present = variable.sample !== undefined && !(variable.sample === null && variable.type !== "json");

    if (variable.required && !present) {
      throw new MailerError({
        code: "INVALID_TEMPLATE",
        message: `required variable "${name}" has no sample`,
        details: { variable: name },
      });
    }

    if (present && !fitsType(variable.sample, variable.type)) {
      throw new MailerError({
        code: "INVALID_TEMPLATE",
        message: `the sample for variable "${name}" does not fit ${variable.type}`,
        details: { variable: name },
      });
    }
  }
}

/** Checks the values a send passes against the declarations, and returns the values to render with. */
export function checkValues({
  variables,
  values,
}: {
  variables: TemplateVariable[];
  values: VariableValues;
}): VariableValues {
  const declared = new Set(variables.map((variable) => variable.name));

  for (const name of Object.keys(values)) {
    if (!declared.has(name)) {
      throw new MailerError({
        code: "UNKNOWN_VARIABLE",
        message: `variable "${name}" is not declared`,
        details: { variable: name },
      });
    }
  }

  for (const variable of variables) {
    const value = values[variable.name];
    if (variable.required && (value === undefined || value === null)) {
      throw new MailerError({
        code: "MISSING_VARIABLE",
        message: `required variable "${variable.name}" has no value`,
        details: { variable: variable.name },
      });
    }
  }

  for (const variable of variables) {
    const value = values[variable.name];
    if (value === undefined || value === null) continue;
    if (!fitsType(value, variable.type)) {
      throw new MailerError({
        code: "INVALID_VARIABLE",
        message: `variable "${variable.name}" must be a ${variable.type}`,
        details: { variable: variable.name, expected: variable.type },
      });
    }
  }

  const checked: VariableValues = {};
  for (const variable of variables) {
    const value = values[variable.name];
    if (value !== undefined && value !== null) checked[variable.name] = value;
  }
  return checked;
}

/** The sample value of each variable that has one, by name. */
export function sampleValues(variables: TemplateVariable[]): VariableValues {
  const samples: VariableValues = {};
  for (const variable of variables) {
    if (variable.sample !== undefined) samples[variable.name] = variable.sample;
  }
  return samples;
}

/** The placeholder names in a subject, each once, in order of first appearance. */
export function placeholders(subject: string): string[] {
  const names: string[] = [];
  for (const match of subject.matchAll(new RegExp(PLACEHOLDER_SOURCE, "g"))) {
    const name = match[1];
    if (name !== undefined && !names.includes(name)) names.push(name);
  }
  return names;
}

/** Refuses a subject that names a variable the template does not declare. */
export function checkSubject({
  subject,
  variables,
}: {
  subject: string;
  variables: TemplateVariable[];
}): void {
  const declared = new Set(variables.map((variable) => variable.name));
  for (const name of placeholders(subject)) {
    if (!declared.has(name)) {
      throw new MailerError({
        code: "UNDECLARED_PLACEHOLDER",
        message: `the subject names undeclared variable "${name}"`,
        details: { variable: name },
      });
    }
  }
}

function renderValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value) ?? "";
}

/** Fills a subject's placeholders from the values. */
export function interpolate({ subject, values }: { subject: string; values: VariableValues }): string {
  return subject.replace(new RegExp(PLACEHOLDER_SOURCE, "g"), (_match, name: string) =>
    renderValue(values[name]),
  );
}
