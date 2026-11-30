import type { BaseboxConfig, Config, ConfigSection, FromConfig, SmtpConfig } from "../../types";

/** The name of every environment variable the mailer reads. */
export const ENV_VARIABLES: readonly string[] = [
  "HOST",
  "PORT",
  "PUBLIC_URL",
  "DATABASE_PATH",
  "MIGRATIONS_DIR",
  "BB_ANON_KEY",
  "BASEBOX_URL",
  "MAILER_ALLOWED_EMAILS",
  "MAILER_FROM_DOMAINS",
  "MAILER_DEFAULT_FROM",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_IGNORE_TLS",
  "SMTP_USER",
  "SMTP_PASS",
  "MAILER_RATE_LIMIT_PER_MINUTE",
  "MAILER_LOG_RETENTION_DAYS",
];

/** The environment is not usable. `variables` names each variable at fault. */
export class ConfigError extends Error {
  /** Each variable at fault, once, in `ENV_VARIABLES` order. */
  readonly variables: string[];

  constructor({ message, variables }: { message: string; variables: string[] }) {
    super(message);
    this.name = "ConfigError";
    this.variables = variables;
  }
}

type Environment = Record<string, string | undefined>;

interface Problem {
  variable: string;
  detail: string;
}

/** The variables a command asks for when it requires a section. */
const SECTION_VARIABLES: Record<ConfigSection, readonly string[]> = {
  basebox: ["BB_ANON_KEY"],
  from: ["MAILER_FROM_DOMAINS", "MAILER_DEFAULT_FROM"],
  smtp: ["SMTP_HOST"],
};

/** Reads a variable, trimming it, and treats an empty result as unset. */
function read({ env, name }: { env: Environment; name: string }): string | undefined {
  const value = env[name]?.trim();
  return value === undefined || value === "" ? undefined : value;
}

function integer(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function parsePort({
  value,
  variable,
  fallback,
  problems,
}: {
  value: string | undefined;
  variable: string;
  fallback: number;
  problems: Problem[];
}): number {
  if (value === undefined) return fallback;
  const parsed = integer(value);
  if (parsed === null || parsed < 1 || parsed > 65535) {
    problems.push({ variable, detail: "must be an integer from 1 to 65535" });
    return fallback;
  }
  return parsed;
}

function parsePositiveInteger({
  value,
  variable,
  fallback,
  problems,
}: {
  value: string | undefined;
  variable: string;
  fallback: number;
  problems: Problem[];
}): number {
  if (value === undefined) return fallback;
  const parsed = integer(value);
  if (parsed === null || parsed < 1) {
    problems.push({ variable, detail: "must be a positive integer" });
    return fallback;
  }
  return parsed;
}

function parseBoolean({
  value,
  variable,
  fallback,
  problems,
}: {
  value: string | undefined;
  variable: string;
  fallback: boolean;
  problems: Problem[];
}): boolean {
  if (value === undefined) return fallback;
  const normalized = value.toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
  if (normalized === "false" || normalized === "0" || normalized === "no") return false;
  problems.push({ variable, detail: "must be true, 1 or yes, or false, 0 or no" });
  return fallback;
}

/** Splits a comma list, trimming, lowercasing, transforming, and dropping repeats. */
function parseList({
  value,
  transform = (item) => item,
}: {
  value: string | undefined;
  transform?: (item: string) => string;
}): string[] {
  if (value === undefined) return [];
  const seen = new Set<string>();
  const items: string[] = [];
  for (const part of value.split(",")) {
    const item = transform(part.trim().toLowerCase());
    if (item === "" || seen.has(item)) continue;
    seen.add(item);
    items.push(item);
  }
  return items;
}

function loadBasebox({ env, problems }: { env: Environment; problems: Problem[] }): BaseboxConfig | null {
  const publicKey = read({ env, name: "BB_ANON_KEY" });
  if (publicKey === undefined) return null;
  if (!publicKey.startsWith("bb_anon_")) {
    problems.push({ variable: "BB_ANON_KEY", detail: "must start with bb_anon_" });
  }
  return { publicKey, baseUrl: read({ env, name: "BASEBOX_URL" }) ?? null };
}

function loadFrom({ env, problems }: { env: Environment; problems: Problem[] }): FromConfig | null {
  const domains = read({ env, name: "MAILER_FROM_DOMAINS" });
  const defaultFrom = read({ env, name: "MAILER_DEFAULT_FROM" });
  if (domains === undefined && defaultFrom === undefined) return null;
  if (domains === undefined || defaultFrom === undefined) {
    const missing = domains === undefined ? "MAILER_FROM_DOMAINS" : "MAILER_DEFAULT_FROM";
    const set = domains === undefined ? "MAILER_DEFAULT_FROM" : "MAILER_FROM_DOMAINS";
    problems.push({ variable: missing, detail: `is required when ${set} is set` });
    return null;
  }
  return {
    domains: parseList({
      value: domains,
      transform: (item) => (item.startsWith("@") ? item.slice(1) : item),
    }),
    defaultFrom,
  };
}

function loadSmtp({ env, problems }: { env: Environment; problems: Problem[] }): SmtpConfig | null {
  const host = read({ env, name: "SMTP_HOST" });
  if (host === undefined) return null;
  const user = read({ env, name: "SMTP_USER" }) ?? null;
  const pass = read({ env, name: "SMTP_PASS" }) ?? null;
  if (user !== null && pass === null) {
    problems.push({ variable: "SMTP_PASS", detail: "is required when SMTP_USER is set" });
  }
  if (pass !== null && user === null) {
    problems.push({ variable: "SMTP_USER", detail: "is required when SMTP_PASS is set" });
  }
  return {
    host,
    port: parsePort({
      value: read({ env, name: "SMTP_PORT" }),
      variable: "SMTP_PORT",
      fallback: 587,
      problems,
    }),
    ignoreTls: parseBoolean({
      value: read({ env, name: "SMTP_IGNORE_TLS" }),
      variable: "SMTP_IGNORE_TLS",
      fallback: false,
      problems,
    }),
    user,
    pass,
  };
}

/** Turns every collected problem into one error, naming each variable once in order. */
function buildError({ problems }: { problems: Problem[] }): ConfigError {
  const details = new Map<string, string>();
  for (const problem of problems) {
    if (!details.has(problem.variable)) details.set(problem.variable, problem.detail);
  }
  const variables = [...details.keys()].sort(
    (left, right) => ENV_VARIABLES.indexOf(left) - ENV_VARIABLES.indexOf(right),
  );
  const message = `invalid environment: ${variables
    .map((variable) => `${variable} ${details.get(variable) ?? "is not usable"}`)
    .join("; ")}`;
  return new ConfigError({ message, variables });
}

/**
 * Parses the environment. `needs` lists the sections that must be present;
 * a command that only reads the database passes none.
 */
export function loadConfig(
  options: {
    env?: Environment;
    needs?: ConfigSection[];
  } = {},
): Config {
  const { env = process.env, needs = [] } = options;
  const problems: Problem[] = [];

  const publicUrl = read({ env, name: "PUBLIC_URL" });
  const config: Config = {
    host: read({ env, name: "HOST" }) ?? "0.0.0.0",
    port: parsePort({
      value: read({ env, name: "PORT" }),
      variable: "PORT",
      fallback: 8787,
      problems,
    }),
    publicUrl: publicUrl === undefined ? null : publicUrl.replace(/\/+$/, ""),
    databasePath: read({ env, name: "DATABASE_PATH" }) ?? "./data/mailer.sqlite",
    allowedEmails: parseList({ value: read({ env, name: "MAILER_ALLOWED_EMAILS" }) }),
    rateLimitPerMinute: parsePositiveInteger({
      value: read({ env, name: "MAILER_RATE_LIMIT_PER_MINUTE" }),
      variable: "MAILER_RATE_LIMIT_PER_MINUTE",
      fallback: 60,
      problems,
    }),
    logRetentionDays: parsePositiveInteger({
      value: read({ env, name: "MAILER_LOG_RETENTION_DAYS" }),
      variable: "MAILER_LOG_RETENTION_DAYS",
      fallback: 90,
      problems,
    }),
    basebox: loadBasebox({ env, problems }),
    from: loadFrom({ env, problems }),
    smtp: loadSmtp({ env, problems }),
  };

  for (const section of needs) {
    if (config[section] !== null) continue;
    for (const variable of SECTION_VARIABLES[section]) {
      problems.push({ variable, detail: `is required by the ${section} section` });
    }
  }

  if (problems.length > 0) throw buildError({ problems });
  return config;
}
