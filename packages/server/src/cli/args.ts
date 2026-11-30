/** A command line split into its words and its flags. */
export interface ParsedArgs {
  /** The words that are not flags, in order. */
  positionals: string[];
  /** Each `--name value` flag. A flag given twice keeps every value, in order. */
  flags: Record<string, string[]>;
  /** Each `--name` given with no value. */
  switches: string[];
}

/** Splits arguments into positionals, valued flags and switches. */
export function parseArgs({
  argv,
  switches = [],
}: {
  argv: string[];
  switches?: string[];
}): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string[]> = {};
  const bare: string[] = [];
  const switchNames = new Set(switches);
  let index = 0;
  let flagsEnded = false;

  while (index < argv.length) {
    const arg = argv[index];
    if (arg === undefined) break;

    if (flagsEnded) {
      positionals.push(arg);
      index += 1;
      continue;
    }

    if (arg === "--") {
      flagsEnded = true;
      index += 1;
      continue;
    }

    if (!arg.startsWith("--")) {
      positionals.push(arg);
      index += 1;
      continue;
    }

    const body = arg.slice(2);
    const equals = body.indexOf("=");

    if (equals !== -1) {
      const name = body.slice(0, equals);
      if (switchNames.has(name)) throw new Error(`flag --${name} does not take a value`);
      (flags[name] ??= []).push(body.slice(equals + 1));
      index += 1;
      continue;
    }

    if (switchNames.has(body)) {
      bare.push(body);
      index += 1;
      continue;
    }

    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) {
      throw new Error(`flag --${body} needs a value`);
    }
    (flags[body] ??= []).push(next);
    index += 2;
  }

  return { positionals, flags, switches: bare };
}

/** Turns `name=value` pairs into an object, refusing one with no `=` or an empty name. */
export function parsePairs(pairs: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const pair of pairs) {
    const equals = pair.indexOf("=");
    if (equals <= 0) throw new Error(`expected name=value, got ${pair}`);
    result[pair.slice(0, equals)] = pair.slice(equals + 1);
  }
  return result;
}
