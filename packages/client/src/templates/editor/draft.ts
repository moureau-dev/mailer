import type {
  Template,
  TemplateInput,
  TemplateVariable,
  VariableType,
  VariableValues,
} from "../../api.ts";

/** One row of the variables table, as typed. */
export interface DraftVariable {
  /** Stable for the life of the row, for React keys. Not sent to the server. */
  key: string;
  name: string;
  type: VariableType;
  required: boolean;
  /** The sample as text: the string itself, a number, `true`/`false`, or JSON. */
  sample: string;
}

/** The editor's form. */
export interface Draft {
  name: string;
  slug: string;
  /** Whether the person typed the slug themselves, so the name no longer drives it. */
  slugTouched: boolean;
  subject: string;
  fromAddress: string;
  source: string;
  variables: DraftVariable[];
}

/** A problem with the draft, and the field it belongs to. */
export interface DraftProblem {
  /** `name`, `slug`, `subject`, `fromAddress`, `source`, or `variables.<key>.name` / `variables.<key>.sample`. */
  field: string;
  message: string;
}

/** The types a variable may have, in the order the select shows them. */
export const VARIABLE_TYPES: readonly VariableType[] = ["string", "number", "boolean", "json"];

/** The source a new template starts from: a small, complete React Email component using one variable, `name`. */
export const STARTER_SOURCE = `import { Body, Container, Heading, Html, Text } from "react-email";

export default function Welcome({ name }: { name: string }) {
  return (
    <Html>
      <Body>
        <Container>
          <Heading>Hello, {name}</Heading>
          <Text>This is a new template. Edit its source and preview it as you go.</Text>
        </Container>
      </Body>
    </Html>
  );
}
`;

const MAX_NAME_LENGTH = 120;
const MAX_SLUG_LENGTH = 64;
const MAX_SUBJECT_LENGTH = 255;
const MAX_VARIABLES = 50;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const LINE_BREAK = /[\r\n]/;
const PLACEHOLDER_SOURCE = "\\{\\{\\s*([A-Za-z_][A-Za-z0-9_]*)\\s*\\}\\}";

let keyCounter = 0;

function variableKey(): string {
  keyCounter += 1;
  return `variable-${keyCounter}`;
}

/** A fresh row for the variables table: an empty name, type `string`, required, an empty sample. */
export function newVariable(): DraftVariable {
  return { key: variableKey(), name: "", type: "string", required: true, sample: "" };
}

/** A draft for a new template: the starter source, the subject `Hello {{name}}`, and one required string variable `name` with the sample `Ada`. */
export function newDraft(): Draft {
  const variable = newVariable();
  return {
    name: "Welcome",
    slug: "welcome",
    slugTouched: false,
    subject: "Hello {{name}}",
    fromAddress: "",
    source: STARTER_SOURCE,
    variables: [{ ...variable, name: "name", sample: "Ada" }],
  };
}

/** The draft of a stored template. */
export function draftFromTemplate(template: Template): Draft {
  return {
    name: template.name,
    slug: template.slug,
    slugTouched: true,
    subject: template.subject,
    fromAddress: template.fromAddress ?? "",
    source: template.source,
    variables: template.variables.map((variable) => ({
      key: variableKey(),
      name: variable.name,
      type: variable.type,
      required: variable.required,
      sample: sampleText({ type: variable.type, value: variable.sample }),
    })),
  };
}

/** A name turned into a slug: lowercase letters, digits and single hyphens, at most 64 characters. */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.slice(0, MAX_SLUG_LENGTH).replace(/-+$/g, "");
}

/** The draft after the name changed: the slug follows the name until the person has typed a slug. */
export function withName({ draft, name }: { draft: Draft; name: string }): Draft {
  return { ...draft, name, slug: draft.slugTouched ? draft.slug : slugify(name) };
}

/** The draft after the person typed a slug. */
export function withSlug({ draft, slug }: { draft: Draft; slug: string }): Draft {
  return { ...draft, slug, slugTouched: slug !== "" };
}

/** A sample's text for a stored value. */
export function sampleText({ type, value }: { type: VariableType; value: unknown }): string {
  if (value === undefined) return "";
  if (value === null) return type === "json" ? "null" : "";
  if (type === "json") return JSON.stringify(value, null, 2) ?? "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value, null, 2) ?? "";
}

/** A sample's value from its text, or why the text does not fit the type. */
export function parseSample({
  type,
  text,
}: {
  type: VariableType;
  text: string;
}): { ok: true; value: unknown } | { ok: false; error: string } {
  switch (type) {
    case "string":
      return { ok: true, value: text };
    case "number": {
      const trimmed = text.trim();
      if (trimmed === "") return { ok: false, error: "Enter a number." };
      const value = Number(trimmed);
      if (!Number.isFinite(value)) return { ok: false, error: "Enter a number." };
      return { ok: true, value };
    }
    case "boolean": {
      const trimmed = text.trim().toLowerCase();
      if (trimmed === "true") return { ok: true, value: true };
      if (trimmed === "false") return { ok: true, value: false };
      return { ok: false, error: "Enter true or false." };
    }
    case "json": {
      if (text.trim() === "") return { ok: false, error: "Enter JSON." };
      try {
        const value: unknown = JSON.parse(text);
        return { ok: true, value };
      } catch {
        return { ok: false, error: "Enter valid JSON." };
      }
    }
  }
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => sameValue(item, b[index]));
  }
  if (a !== null && b !== null && typeof a === "object" && typeof b === "object") {
    const aRecord = a as Record<string, unknown>;
    const bRecord = b as Record<string, unknown>;
    const aKeys = Object.keys(aRecord);
    const bKeys = Object.keys(bRecord);
    return aKeys.length === bKeys.length && aKeys.every((key) => sameValue(aRecord[key], bRecord[key]));
  }
  return false;
}

/** What is wrong with the draft, checked in the browser before the server is asked. Empty when nothing is. */
export function draftProblems(draft: Draft): DraftProblem[] {
  const problems: DraftProblem[] = [];
  const add = (field: string, message: string) => {
    if (!problems.some((problem) => problem.field === field)) problems.push({ field, message });
  };

  const name = draft.name.trim();
  if (name === "" || name.length > MAX_NAME_LENGTH) add("name", "Enter a name of at most 120 characters.");

  const slug = draft.slug.trim();
  if (!SLUG_PATTERN.test(slug) || slug.length > MAX_SLUG_LENGTH) {
    add("slug", "Use lowercase letters, digits and single hyphens, at most 64 characters.");
  }

  const subject = draft.subject.trim();
  if (subject === "" || subject.length > MAX_SUBJECT_LENGTH || LINE_BREAK.test(subject)) {
    add("subject", "Enter a subject of at most 255 characters on one line.");
  }

  if (draft.source.trim() === "") add("source", "Enter the template source.");

  if (draft.variables.length > MAX_VARIABLES) add("variables", "A template may have at most 50 variables.");

  const seen = new Set<string>();
  for (const variable of draft.variables) {
    const variableName = variable.name.trim();
    const nameField = `variables.${variable.key}.name`;
    const sampleField = `variables.${variable.key}.sample`;

    if (!NAME_PATTERN.test(variableName)) {
      add(nameField, "Use a name of letters, digits and underscores, starting with a letter or an underscore.");
    } else if (seen.has(variableName)) {
      add(nameField, `The variable "${variableName}" is declared twice.`);
    }
    seen.add(variableName);

    if (variable.sample.trim() === "") {
      if (variable.required) add(sampleField, "A required variable needs a sample.");
    } else {
      const parsed = parseSample({ type: variable.type, text: variable.sample });
      if (!parsed.ok) add(sampleField, parsed.error);
    }
  }

  const declared = new Set(draft.variables.map((variable) => variable.name.trim()));
  for (const match of subject.matchAll(new RegExp(PLACEHOLDER_SOURCE, "g"))) {
    const placeholder = match[1];
    if (placeholder !== undefined && !declared.has(placeholder)) {
      add("subject", `The subject names the undeclared variable "${placeholder}".`);
      break;
    }
  }

  return problems;
}

/** The variables as the server takes them, leaving out the sample of a row whose text does not parse. */
export function draftVariables(draft: Draft): TemplateVariable[] {
  return draft.variables.map((variable) => {
    const base: TemplateVariable = {
      name: variable.name.trim(),
      type: variable.type,
      required: variable.required,
      sample: undefined,
    };
    if (variable.sample.trim() === "") return base;
    const parsed = parseSample({ type: variable.type, text: variable.sample });
    return parsed.ok ? { ...base, sample: parsed.value } : base;
  });
}

/** The draft as the server takes it. Call only when `draftProblems` is empty. */
export function draftToInput(draft: Draft): TemplateInput {
  const fromAddress = draft.fromAddress.trim();
  return {
    name: draft.name.trim(),
    slug: draft.slug.trim(),
    subject: draft.subject.trim(),
    fromAddress: fromAddress === "" ? null : fromAddress,
    source: draft.source,
    variables: draftVariables(draft),
  };
}

/** The sample values by variable name, for the preview and the test send. Rows without a usable sample are left out. */
export function draftSampleValues(draft: Draft): VariableValues {
  const values: VariableValues = {};
  for (const variable of draftVariables(draft)) {
    if (variable.sample !== undefined) values[variable.name] = variable.sample;
  }
  return values;
}

/** Whether two drafts would save differently. Row keys and `slugTouched` do not count. */
export function sameDraft({ a, b }: { a: Draft; b: Draft }): boolean {
  if (
    a.name.trim() !== b.name.trim() ||
    a.slug.trim() !== b.slug.trim() ||
    a.subject.trim() !== b.subject.trim() ||
    a.fromAddress.trim() !== b.fromAddress.trim() ||
    a.source !== b.source ||
    a.variables.length !== b.variables.length
  ) {
    return false;
  }
  return a.variables.every((variable, index) => {
    const other = b.variables[index];
    if (other === undefined) return false;
    if (
      variable.name.trim() !== other.name.trim() ||
      variable.type !== other.type ||
      variable.required !== other.required
    ) {
      return false;
    }
    return sameValue(comparableSample(variable), comparableSample(other));
  });
}

function comparableSample(variable: DraftVariable): unknown {
  if (variable.sample.trim() === "") return "";
  const parsed = parseSample({ type: variable.type, text: variable.sample });
  return parsed.ok ? parsed.value : variable.sample;
}

/** A way the editor shows to send a template: the JavaScript SDK, plain `fetch`, or curl. */
export type SnippetKind = "sdk" | "fetch" | "curl";

/** The ways to send a template, in the order the tabs show them. */
export const SNIPPET_KINDS: readonly { kind: SnippetKind; label: string }[] = [
  { kind: "sdk", label: "JS SDK" },
  { kind: "fetch", label: "JS (fetch)" },
  { kind: "curl", label: "curl" },
];

const SNIPPET_RECIPIENT = "person@example.com";

/** The fields of the message a snippet sends, as the lines of an object literal at an indentation. */
function messageLines({
  slug,
  samples,
  indent,
}: {
  slug: string;
  samples: TemplateVariable[];
  indent: string;
}): string[] {
  const lines = [`${indent}to: ${JSON.stringify(SNIPPET_RECIPIENT)},`, `${indent}template: ${JSON.stringify(slug)},`];
  if (samples.length > 0) {
    lines.push(`${indent}variables: {`);
    for (const variable of samples) {
      lines.push(`${indent}  ${variable.name}: ${JSON.stringify(variable.sample)},`);
    }
    lines.push(`${indent}},`);
  }
  return lines;
}

/**
 * Code that sends this template, with its sample values as the variables: a
 * call of the JavaScript SDK, a `fetch`, or a curl command. The last two post
 * to `origin`, the address of the instance.
 */
export function sendSnippet({
  kind,
  slug,
  variables,
  origin,
}: {
  kind: SnippetKind;
  slug: string;
  variables: TemplateVariable[];
  origin: string;
}): string {
  const samples = variables.filter((variable) => variable.sample !== undefined);
  const url = `${origin}/v1/emails`;

  if (kind === "sdk") {
    return [
      `import { Mailer } from "@moureau/mailer";`,
      ``,
      `const mailer = new Mailer({ apiKey: process.env.MAILER_API_KEY! });`,
      ``,
      `const { data, error } = await mailer.emails.send({`,
      ...messageLines({ slug, samples, indent: "  " }),
      `});`,
    ].join("\n");
  }

  if (kind === "fetch") {
    return [
      `const response = await fetch(${JSON.stringify(url)}, {`,
      `  method: "POST",`,
      `  headers: {`,
      "    Authorization: `Bearer ${process.env.MAILER_API_KEY}`,",
      `    "Content-Type": "application/json",`,
      `  },`,
      `  body: JSON.stringify({`,
      ...messageLines({ slug, samples, indent: "    " }),
      `  }),`,
      `});`,
      ``,
      `// { id } when the send was accepted, { error, code } when it was refused.`,
      `const data = await response.json();`,
    ].join("\n");
  }

  const body = JSON.stringify({
    to: SNIPPET_RECIPIENT,
    template: slug,
    ...(samples.length > 0
      ? { variables: Object.fromEntries(samples.map((variable) => [variable.name, variable.sample])) }
      : {}),
  });
  return [
    `curl ${url} \\`,
    `  -H "Authorization: Bearer $MAILER_API_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    // The body sits in single quotes, so one inside it has to close them, stand escaped, and open them again.
    `  -d '${body.replaceAll("'", "'\\''")}'`,
  ].join("\n");
}
