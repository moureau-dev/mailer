import { t } from "elysia";
import type { TemplateVariable } from "@mailer/core/types";

/** One declared variable, as the dashboard sends it. Its sample may be left out. */
export const variableSchema = t.Object({
  name: t.String(),
  type: t.Union([t.Literal("string"), t.Literal("number"), t.Literal("boolean"), t.Literal("json")]),
  required: t.Boolean(),
  sample: t.Optional(t.Unknown()),
});

/** The variables of a request as core takes them: every one with its `sample` key present. */
export function toVariables(variables: (typeof variableSchema.static)[]): TemplateVariable[] {
  return variables.map((variable) => ({
    name: variable.name,
    type: variable.type,
    required: variable.required,
    sample: variable.sample,
  }));
}
