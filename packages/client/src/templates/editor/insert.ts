/** An edit of a source: the text that goes at `at`, replacing what runs up to `to` when it is given. */
export interface SourceChange {
  at: number;
  insert: string;
  /** The end of the replaced text. Without it the change only inserts. */
  to?: number;
}

/** A change that puts tags in a template's head, and where those tags sit inside its `insert`. */
export interface HeadChange extends SourceChange {
  tagRange: { from: number; to: number };
}

const NAMED_IMPORT = /import\s*\{([^}]*)\}\s*from\s*(["'])react-email\2/;

/** The name a part of an import list binds in the module: `Img`, or `Picture` for `Img as Picture`. */
function boundName(part: string): string {
  const words = part.trim().split(/\s+/);
  return words[words.length - 1] ?? "";
}

/**
 * The change that makes a template import some react-email components, or null
 * when it already imports them all. The missing names join the template's own
 * `import { ... } from "react-email"`, in that import's style; a template with
 * no such import gets one at the top.
 */
export function importChange({
  source,
  components,
}: {
  source: string;
  components: readonly string[];
}): SourceChange | null {
  const match = NAMED_IMPORT.exec(source);
  const inner = match?.[1] ?? "";
  const bound = new Set(inner.split(",").map(boundName));
  const missing = [...new Set(components)].filter((component) => !bound.has(component));
  if (missing.length === 0) return null;
  if (!match) return { at: 0, insert: `import { ${missing.join(", ")} } from "react-email";\n` };

  const start = match.index + match[0].indexOf("{") + 1;
  const names = inner.trimEnd();
  if (names.trim() === "") return { at: start, insert: ` ${missing.join(", ")} ` };

  const at = start + names.length;
  const trailingComma = names.endsWith(",");
  if (!names.includes("\n")) {
    return { at, insert: `${trailingComma ? " " : ", "}${missing.join(", ")}` };
  }

  // One name per line: the new ones take the last name's indentation.
  const indent = /(?:^|\n)([ \t]*)\S[^\n]*$/.exec(names)?.[1] ?? "";
  return {
    at,
    insert: trailingComma
      ? missing.map((name) => `\n${indent}${name},`).join("")
      : missing.map((name) => `,\n${indent}${name}`).join(""),
  };
}

/** The whitespace that starts the line holding a position. */
function lineIndent({ source, at }: { source: string; at: number }): string {
  const lineStart = source.lastIndexOf("\n", at - 1) + 1;
  return /^[ \t]*/.exec(source.slice(lineStart))?.[0] ?? "";
}

/**
 * The change that puts tags in a template's `<Head>`, or null when the
 * template has no `<Html>` element to put a head in. The tags go after what
 * the head already holds; an empty or self-closing `<Head />` is opened up for
 * them; a template without a head gets one right after its `<Html>` tag. Each
 * goes one indent deeper than the line it nests in, in tabs when that line uses
 * tabs and two spaces otherwise.
 *
 * This matches text in the TSX rather than parsing it, so it expects tags
 * written the usual way: no `>` inside an attribute, no head in a comment.
 */
export function headChange({ source, tags }: { source: string; tags: readonly string[] }): HeadChange | null {
  const html = /<Html\b[^>]*>/.exec(source);
  const head = /<Head\b([^>]*)>/.exec(source);
  const reference = head ?? html;
  if (!reference) return null;

  const outer = lineIndent({ source, at: reference.index });
  const tabbed = [html, head].some((tag) => tag && lineIndent({ source, at: tag.index }).includes("\t"));
  const unit = tabbed ? "\t" : "  ";
  const indented = (depth: string) =>
    tags.map((tag) => tag.split("\n").map((line) => depth + line).join("\n")).join("\n");

  /** A whole head holding the tags, its `</Head>` at `depth`, and where the tags sit in it. */
  const wrapped = ({ depth, open }: { depth: string; open: string }) => {
    const opening = `${open}\n`;
    const body = indented(depth + unit);
    const from = opening.length + depth.length + unit.length;
    return { text: `${opening}${body}\n${depth}</Head>`, from, to: opening.length + body.length };
  };

  if (!head) {
    const lead = `\n${outer}${unit}`;
    const block = wrapped({ depth: outer + unit, open: "<Head>" });
    return {
      at: reference.index + reference[0].length,
      insert: lead + block.text,
      tagRange: { from: lead.length + block.from, to: lead.length + block.to },
    };
  }

  const inside = head[1] ?? "";
  const openEnd = head.index + head[0].length;
  const close = /\/\s*$/.test(inside) ? null : /<\/Head\s*>/.exec(source.slice(openEnd));
  const closeAt = close ? openEnd + close.index : openEnd;

  if (!close || source.slice(openEnd, closeAt).trim() === "") {
    // An empty or self-closing head is replaced by one that holds the tags.
    const block = wrapped({ depth: outer, open: `<Head${inside.replace(/\s*\/\s*$/, "")}>` });
    return {
      at: head.index,
      to: close ? closeAt + close[0].length : openEnd,
      insert: block.text,
      tagRange: { from: block.from, to: block.to },
    };
  }

  const body = indented(outer + unit);
  const first = outer.length + unit.length;
  const lineStart = source.lastIndexOf("\n", closeAt - 1) + 1;
  if (source.slice(lineStart, closeAt).trim() === "") {
    // `</Head>` on a line of its own: the tags go on the lines before it.
    return { at: lineStart, insert: `${body}\n`, tagRange: { from: first, to: body.length } };
  }
  return { at: closeAt, insert: `\n${body}\n${outer}`, tagRange: { from: 1 + first, to: 1 + body.length } };
}

/** A source with a change applied, for showing what an insertion does. */
export function applyChange({ source, change }: { source: string; change: SourceChange | null }): string {
  if (!change) return source;
  return source.slice(0, change.at) + change.insert + source.slice(change.to ?? change.at);
}
