/** One insertion into a source: the text, and the position it goes at. */
export interface SourceChange {
  at: number;
  insert: string;
}

const NAMED_IMPORT = /import\s*\{([^}]*)\}\s*from\s*(["'])react-email\2/;

/** The name a part of an import list binds in the module: `Img`, or `Picture` for `Img as Picture`. */
function boundName(part: string): string {
  const words = part.trim().split(/\s+/);
  return words[words.length - 1] ?? "";
}

/**
 * The change that makes a template import a react-email component, or null when
 * it already does. The name joins the template's own `import { ... } from
 * "react-email"`, in that import's style; a template with no such import gets
 * one at the top.
 */
export function importChange({ source, component }: { source: string; component: string }): SourceChange | null {
  const match = NAMED_IMPORT.exec(source);
  if (!match) return { at: 0, insert: `import { ${component} } from "react-email";\n` };

  const inner = match[1] ?? "";
  if (inner.split(",").some((part) => boundName(part) === component)) return null;

  const start = match.index + match[0].indexOf("{") + 1;
  const names = inner.trimEnd();
  if (names.trim() === "") return { at: start, insert: ` ${component} ` };

  const at = start + names.length;
  const trailingComma = names.endsWith(",");
  if (!names.includes("\n")) return { at, insert: trailingComma ? ` ${component}` : `, ${component}` };

  // One name per line: the new one takes the last name's indentation.
  const indent = /(?:^|\n)([ \t]*)\S[^\n]*$/.exec(names)?.[1] ?? "";
  return { at, insert: trailingComma ? `\n${indent}${component},` : `,\n${indent}${component}` };
}

/** A source with a change applied, for showing what an insertion does. */
export function applyChange({ source, change }: { source: string; change: SourceChange | null }): string {
  if (!change) return source;
  return source.slice(0, change.at) + change.insert + source.slice(change.at);
}
