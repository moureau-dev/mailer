import type { TemplateVariable } from "./variables.ts";

/** An email template: one TSX module and the variables it takes as props. */
export interface Template {
  id: string;
  /** What a send names. Lowercase letters, digits and hyphens. */
  slug: string;
  name: string;
  /** May hold `{{variable}}` placeholders. */
  subject: string;
  /** The From address, or null for the instance default. */
  fromAddress: string | null;
  /** The TSX source. Its default export is the component. */
  source: string;
  variables: TemplateVariable[];
  createdBy: string;
  updatedBy: string;
  createdAt: number;
  updatedAt: number;
}

/** A template as a list shows it, without its source. */
export type TemplateSummary = Omit<Template, "source">;

/** What a person fills in to create a template, or to replace one. */
export interface TemplateInput {
  slug: string;
  name: string;
  subject: string;
  fromAddress?: string | null;
  source: string;
  variables: TemplateVariable[];
}

/** A template rendered with a set of values. */
export interface Rendered {
  html: string;
  text: string;
}
