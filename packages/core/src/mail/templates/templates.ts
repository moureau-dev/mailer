import type { Db } from "../../platform/db";
import { assertFromAllowed, formatAddress, parseAddress } from "../../rules/addresses";
import {
  checkSubject,
  checkValues,
  interpolate,
  sampleValues,
  validateDeclarations,
} from "../../rules/variables";
import {
  MailerError,
  type Rendered,
  type Template,
  type TemplateInput,
  type TemplateSummary,
  type TemplateVariable,
  type VariableValues,
} from "../../types";
import type { Renderer } from "../render";

/** The longest slug a template may have. */
export const MAX_SLUG_LENGTH = 64;
/** The longest name a template may have. */
export const MAX_NAME_LENGTH = 120;
/** The longest subject a template may have. */
export const MAX_SUBJECT_LENGTH = 255;
/** The largest source a template may have, in UTF-8 bytes. */
export const MAX_SOURCE_BYTES = 200_000;
/** The most variables a template may declare. */
export const MAX_VARIABLES = 50;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LINE_BREAK = /[\r\n]/;

function refuseTemplate({ field, message }: { field: string; message: string }): never {
  throw new MailerError({
    code: "INVALID_TEMPLATE",
    message,
    details: { field },
  });
}

function refuseTemplateNotFound({ id }: { id: string }): never {
  throw new MailerError({
    code: "TEMPLATE_NOT_FOUND",
    message: "Template not found",
    details: { id },
  });
}

function tidyFromAddress({
  value,
  fromDomains,
}: {
  value: string | null | undefined;
  fromDomains?: string[];
}): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = parseAddress(value);
  if (fromDomains !== undefined) assertFromAllowed({ from: value, domains: fromDomains });
  return formatAddress(parsed);
}

/**
 * Checks what a person typed and returns it tidied: trimmed, with the From
 * address normalised.
 */
export function validateTemplateInput({
  input,
  fromDomains,
}: {
  input: TemplateInput;
  fromDomains?: string[];
}): TemplateInput {
  const slug = input.slug.trim();
  if (!SLUG_PATTERN.test(slug) || slug.length > MAX_SLUG_LENGTH) {
    refuseTemplate({ field: "slug", message: "Invalid template slug" });
  }

  const name = input.name.trim();
  if (name === "" || name.length > MAX_NAME_LENGTH) {
    refuseTemplate({ field: "name", message: "Invalid template name" });
  }

  const subject = input.subject.trim();
  if (subject === "" || subject.length > MAX_SUBJECT_LENGTH || LINE_BREAK.test(subject)) {
    refuseTemplate({ field: "subject", message: "Invalid template subject" });
  }

  if (input.source.trim() === "") {
    refuseTemplate({ field: "source", message: "The template source is empty" });
  }
  if (new TextEncoder().encode(input.source).length > MAX_SOURCE_BYTES) {
    refuseTemplate({ field: "source", message: "The template source is too large" });
  }

  if (input.variables.length > MAX_VARIABLES) {
    refuseTemplate({ field: "variables", message: "Too many template variables" });
  }
  validateDeclarations(input.variables);
  checkSubject({ subject, variables: input.variables });

  const fromAddress = tidyFromAddress({ value: input.fromAddress, fromDomains });

  return {
    slug,
    name,
    subject,
    fromAddress,
    source: input.source,
    variables: input.variables,
  };
}

/** Renders a source that is not saved, for the preview. */
export async function previewTemplate({
  renderer,
  source,
  subject,
  variables,
  values,
}: {
  renderer: Renderer;
  source: string;
  subject: string;
  variables: TemplateVariable[];
  /** Defaults to the variables' samples. */
  values?: VariableValues;
}): Promise<Rendered & { subject: string }> {
  validateDeclarations(variables);
  checkSubject({ subject, variables });

  const checked = checkValues({ variables, values: values ?? sampleValues(variables) });
  const rendered = await renderer.render({ source, props: checked });
  return { html: rendered.html, text: rendered.text, subject: interpolate({ subject, values: checked }) };
}

async function renderWithSamples({
  renderer,
  input,
}: {
  renderer: Renderer;
  input: TemplateInput;
}): Promise<void> {
  const values = checkValues({ variables: input.variables, values: sampleValues(input.variables) });
  await renderer.render({ source: input.source, props: values });
}

/** Validates, renders with the samples, then stores a new template. */
export async function createTemplate({
  db,
  renderer,
  input,
  by,
  fromDomains,
}: {
  db: Db;
  renderer: Renderer;
  input: TemplateInput;
  by: string;
  fromDomains?: string[];
}): Promise<Template> {
  const tidied = validateTemplateInput({ input, fromDomains });
  await renderWithSamples({ renderer, input: tidied });
  return db.templates.create({ input: tidied, by });
}

/** Validates, renders with the samples, then replaces a template. */
export async function updateTemplate({
  db,
  renderer,
  id,
  input,
  by,
  fromDomains,
}: {
  db: Db;
  renderer: Renderer;
  id: string;
  input: TemplateInput;
  by: string;
  fromDomains?: string[];
}): Promise<Template> {
  if (db.templates.get(id) === null) refuseTemplateNotFound({ id });

  const tidied = validateTemplateInput({ input, fromDomains });
  await renderWithSamples({ renderer, input: tidied });

  const updated = db.templates.update({ id, input: tidied, by });
  if (updated === null) refuseTemplateNotFound({ id });
  return updated;
}

/** Deletes a template. */
export function deleteTemplate({ db, id }: { db: Db; id: string }): void {
  if (!db.templates.delete(id)) refuseTemplateNotFound({ id });
}

/** A template by id. */
export function getTemplate({ db, id }: { db: Db; id: string }): Template {
  const template = db.templates.get(id);
  if (template === null) refuseTemplateNotFound({ id });
  return template;
}

/** A template by slug. */
export function getTemplateBySlug({ db, slug }: { db: Db; slug: string }): Template {
  const template = db.templates.getBySlug(slug);
  if (template === null) {
    throw new MailerError({
      code: "TEMPLATE_NOT_FOUND",
      message: "Template not found",
      details: { slug },
    });
  }
  return template;
}

/** Every template without its source, most recently updated first. */
export function listTemplates({ db }: { db: Db }): TemplateSummary[] {
  return db.templates.list();
}
