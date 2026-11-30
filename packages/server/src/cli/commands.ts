import { prune } from "@mailer/core/mail/history";
import { createKey, deleteKey, listKeys, rotateKey } from "@mailer/core/mail/keys";
import { createRenderer, type Renderer } from "@mailer/core/mail/render";
import { send } from "@mailer/core/mail/send";
import { createTransport, type Transport } from "@mailer/core/mail/smtp";
import { getTemplateBySlug, previewTemplate } from "@mailer/core/mail/templates";
import { ConfigError, loadConfig } from "@mailer/core/platform/config";
import { Db } from "@mailer/core/platform/db";
import { sampleValues } from "@mailer/core/rules/variables";
import {
  MailerError,
  type Config,
  type ConfigSection,
  type SendMessage,
  type SmtpConfig,
  type TemplateVariable,
  type VariableValues,
} from "@mailer/core/types";
import { type ParsedArgs, parseArgs, parsePairs } from "./args.ts";

/** Where a command writes. */
export interface CliIo {
  out: (line: string) => void;
  err: (line: string) => void;
}

/** How a command builds the two things a test replaces. */
export interface CliFactories {
  renderer: () => Renderer;
  transport: (smtp: SmtpConfig) => Transport;
}

/** The usage text. */
export const USAGE = [
  "usage: mailer <command>",
  "",
  "  keys list",
  "  keys create <name>",
  "  keys rotate <id>",
  "  keys delete <id>",
  "  send --to <address> [--to ...] [--cc ...] [--bcc ...] [--from <address>] [--reply-to <address>] --template <slug> [--var name=value ...] [--subject <text>]",
  "  send --to <address> [--to ...] [--cc ...] [--bcc ...] [--from <address>] [--reply-to <address>] --subject <text> (--html <html> or --text <text>)",
  "  render --template <slug> [--var name=value ...] [--text]",
  "  prune",
  "  serve",
].join("\n");

/** A refusal for a command line that is not usable. */
class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

function refuseUsage(message: string): never {
  throw new UsageError(message);
}

/** Splits a command's arguments, reporting a bad one as wrong usage. */
function splitArgs({ argv, switches }: { argv: string[]; switches?: string[] }): ParsedArgs {
  try {
    return parseArgs({ argv, switches });
  } catch (error) {
    refuseUsage(error instanceof Error ? error.message : String(error));
  }
}

/** Reads `--var` pairs, reporting a bad one as wrong usage. */
function readPairs({ pairs }: { pairs: string[] }): Record<string, string> {
  try {
    return parsePairs(pairs);
  } catch (error) {
    refuseUsage(error instanceof Error ? error.message : String(error));
  }
}

function flag({ flags, name }: { flags: Record<string, string[]>; name: string }): string | undefined {
  return flags[name]?.[0];
}

/** Loads the configuration, opens the database, and closes it whatever the command does. */
async function withDatabase<T>({
  env,
  needs,
  run,
}: {
  env: Record<string, string | undefined>;
  needs?: ConfigSection[];
  run: (context: { config: Config; db: Db }) => T | Promise<T>;
}): Promise<T> {
  const config = loadConfig({ env, needs });
  const db = new Db(config.databasePath);
  try {
    return await run({ config, db });
  } finally {
    db.close();
  }
}

/** Turns text values into each declared variable's type. Undeclared names stay text. */
function convertVariables({
  pairs,
  variables,
}: {
  pairs: Record<string, string>;
  variables: TemplateVariable[];
}): VariableValues {
  const declared = new Map(variables.map((variable) => [variable.name, variable]));
  const values: VariableValues = {};

  for (const [name, text] of Object.entries(pairs)) {
    const declaration = declared.get(name);
    if (declaration === undefined) {
      values[name] = text;
      continue;
    }

    switch (declaration.type) {
      case "string":
        values[name] = text;
        break;
      case "number": {
        const parsed = Number(text);
        values[name] = Number.isFinite(parsed) ? parsed : text;
        break;
      }
      case "boolean":
        values[name] = text === "true" ? true : text === "false" ? false : text;
        break;
      case "json":
        try {
          values[name] = JSON.parse(text) as unknown;
        } catch {
          refuseUsage(`--var ${name} is not valid JSON: ${text}`);
        }
        break;
    }
  }

  return values;
}

async function runKeys({
  argv,
  env,
  io,
}: {
  argv: string[];
  env: Record<string, string | undefined>;
  io: CliIo;
}): Promise<number> {
  const [subcommand, ...rest] = argv;
  if (subcommand === undefined) refuseUsage("keys needs a subcommand");

  const parsed = splitArgs({ argv: rest });

  if (subcommand === "list") {
    return withDatabase({
      env,
      run: ({ db }) => {
        for (const key of listKeys({ db })) {
          io.out(
            [
              key.id,
              key.prefix,
              key.name,
              new Date(key.createdAt * 1000).toISOString(),
              key.lastUsedAt === null ? "never" : new Date(key.lastUsedAt * 1000).toISOString(),
            ].join("  "),
          );
        }
        return 0;
      },
    });
  }

  if (subcommand === "create") {
    const name = parsed.positionals[0];
    if (name === undefined) refuseUsage("keys create needs a name");
    return withDatabase({
      env,
      run: ({ db }) => {
        const issued = createKey({ db, name, by: "cli" });
        io.out(issued.secret);
        io.err(`created key ${issued.key.id} (${issued.key.name})`);
        return 0;
      },
    });
  }

  if (subcommand === "rotate") {
    const id = parsed.positionals[0];
    if (id === undefined) refuseUsage("keys rotate needs an id");
    return withDatabase({
      env,
      run: ({ db }) => {
        const issued = rotateKey({ db, id });
        io.out(issued.secret);
        io.err(`rotated key ${issued.key.id}`);
        return 0;
      },
    });
  }

  if (subcommand === "delete") {
    const id = parsed.positionals[0];
    if (id === undefined) refuseUsage("keys delete needs an id");
    return withDatabase({
      env,
      run: ({ db }) => {
        deleteKey({ db, id });
        io.out(`deleted key ${id}`);
        return 0;
      },
    });
  }

  return refuseUsage(`unknown keys subcommand: ${subcommand}`);
}

async function runSend({
  argv,
  env,
  io,
  factories,
}: {
  argv: string[];
  env: Record<string, string | undefined>;
  io: CliIo;
  factories?: Partial<CliFactories>;
}): Promise<number> {
  const { flags } = splitArgs({ argv });
  const to = flags.to;
  if (to === undefined || to.length === 0) refuseUsage("send needs a recipient with --to");

  return withDatabase({
    env,
    needs: ["from", "smtp"],
    run: async ({ config, db }) => {
      const from = config.from;
      const smtp = config.smtp;
      if (from === null || smtp === null) {
        throw new ConfigError({
          message: "send needs the from and smtp sections of the configuration",
          variables: [],
        });
      }

      const renderer = (factories?.renderer ?? createRenderer)();
      const transport = (factories?.transport ?? createTransport)(smtp);
      try {
        const templateSlug = flag({ flags, name: "template" });
        const pairs = flags.var === undefined ? undefined : readPairs({ pairs: flags.var });
        let variables: VariableValues | undefined;
        if (pairs !== undefined) {
          if (templateSlug === undefined) {
            variables = { ...pairs };
          } else {
            const template = getTemplateBySlug({ db, slug: templateSlug });
            variables = convertVariables({ pairs, variables: template.variables });
          }
        }

        const fromAddress = flag({ flags, name: "from" });
        const replyTo = flag({ flags, name: "reply-to" });
        const subject = flag({ flags, name: "subject" });
        const html = flag({ flags, name: "html" });
        const text = flag({ flags, name: "text" });

        const message: SendMessage = {
          to,
          ...(flags.cc === undefined ? {} : { cc: flags.cc }),
          ...(flags.bcc === undefined ? {} : { bcc: flags.bcc }),
          ...(fromAddress === undefined ? {} : { from: fromAddress }),
          ...(replyTo === undefined ? {} : { replyTo }),
          ...(subject === undefined ? {} : { subject }),
          ...(templateSlug === undefined ? {} : { template: templateSlug }),
          ...(variables === undefined ? {} : { variables }),
          ...(html === undefined ? {} : { html }),
          ...(text === undefined ? {} : { text }),
        };

        const email = await send({
          deps: { db, renderer, transport, from },
          message,
          sender: { kind: "cli" },
        });
        io.out(`sent ${email.id}`);
        return 0;
      } finally {
        renderer.close();
        transport.close();
      }
    },
  });
}

async function runRender({
  argv,
  env,
  io,
  factories,
}: {
  argv: string[];
  env: Record<string, string | undefined>;
  io: CliIo;
  factories?: Partial<CliFactories>;
}): Promise<number> {
  const parsed = splitArgs({ argv, switches: ["text"] });
  const slug = flag({ flags: parsed.flags, name: "template" });
  if (slug === undefined) refuseUsage("render needs --template");

  return withDatabase({
    env,
    run: async ({ db }) => {
      const renderer = (factories?.renderer ?? createRenderer)();
      try {
        const template = getTemplateBySlug({ db, slug });
        const values =
          parsed.flags.var === undefined
            ? sampleValues(template.variables)
            : convertVariables({
                pairs: readPairs({ pairs: parsed.flags.var }),
                variables: template.variables,
              });
        const rendered = await previewTemplate({
          renderer,
          source: template.source,
          subject: template.subject,
          variables: template.variables,
          values,
        });
        io.out(parsed.switches.includes("text") ? rendered.text : rendered.html);
        return 0;
      } finally {
        renderer.close();
      }
    },
  });
}

async function runPrune({
  env,
  io,
}: {
  env: Record<string, string | undefined>;
  io: CliIo;
}): Promise<number> {
  return withDatabase({
    env,
    run: ({ config, db }) => {
      const removed = prune({ db, retentionDays: config.logRetentionDays });
      io.out(`pruned ${removed.emails} emails and ${removed.sessions} sessions`);
      return 0;
    },
  });
}

/** Runs one command and returns its exit code. */
export async function runCommand({
  argv,
  env = process.env,
  io = {
    out: (line: string) => console.log(line),
    err: (line: string) => console.error(line),
  },
  factories = {},
}: {
  /** The command and its arguments, without the program name. */
  argv: string[];
  env?: Record<string, string | undefined>;
  io?: CliIo;
  factories?: Partial<CliFactories>;
}): Promise<number> {
  try {
    const [command, ...rest] = argv;
    if (command === "keys") return await runKeys({ argv: rest, env, io });
    if (command === "send") return await runSend({ argv: rest, env, io, factories });
    if (command === "render") return await runRender({ argv: rest, env, io, factories });
    if (command === "prune") return await runPrune({ env, io });
    return refuseUsage(command === undefined ? "a command is required" : `unknown command: ${command}`);
  } catch (error) {
    if (error instanceof UsageError) {
      io.err(error.message);
      io.err(USAGE);
      return 2;
    }
    if (error instanceof MailerError) {
      io.err(`error: ${error.message} (${error.code})`);
      return 1;
    }
    if (error instanceof ConfigError) {
      io.err(`error: ${error.message}`);
      return 1;
    }
    throw error;
  }
}
