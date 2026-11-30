import type { TemplateSummary } from "../api.ts";

/** The templates whose name, slug or subject contains the query, in the order given. */
export function filterTemplates({ templates, query }: { templates: TemplateSummary[]; query: string }): TemplateSummary[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...templates];
  return templates.filter((template) => {
    const haystack = `${template.name} ${template.slug} ${template.subject}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** "No variables", "1 variable" or "n variables". */
export function variableCount(count: number): string {
  if (count === 0) return "No variables";
  if (count === 1) return "1 variable";
  return `${count} variables`;
}
