const ARBITRARY_COLOUR = /(?<![\w\]-])((?:[\w-]+:)*-?[a-z][\w-]*-\[#([^\]\s"'`]*)(\]?))/gi;
const HEX_COLOUR = /^(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * The Tailwind classes in a source that give a colour as `[#...]` without it
 * being a whole hex colour, such as `bg-[#]` or `text-[#12`. Tailwind passes
 * what is between the brackets on as it is, and the stylesheet it makes then
 * fails to parse with a message that names no class.
 */
export function unfinishedColourClasses(source: string): string[] {
  const found = new Set<string>();
  for (const match of source.matchAll(ARBITRARY_COLOUR)) {
    const [, name = "", hex = "", closed = ""] = match;
    if (closed === "" || !HEX_COLOUR.test(hex)) found.add(name);
  }
  return [...found];
}

/** A render failure's message, with the classes that probably caused it when the source has any. */
export function withClassHint({ message, source }: { message: string; source: string }): string {
  const classes = unfinishedColourClasses(source);
  if (classes.length === 0) return message;
  const list = classes.map((name) => `\`${name}\``).join(", ");
  const subject = classes.length === 1 ? "this Tailwind class, whose colour is" : "these Tailwind classes, whose colours are";
  return `${message}. Check ${subject} not a complete hex value: ${list}`;
}
