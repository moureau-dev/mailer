/** How to reach the SMTP relay. */
export interface SmtpConfig {
  host: string;
  port: number;
  /** Skip STARTTLS, for a relay on a trusted network. */
  ignoreTls: boolean;
  /** Set together with `pass`, for a relay that asks for a login. */
  user: string | null;
  pass: string | null;
}

/** The Basebox project sign-in goes through. The key is public by design. */
export interface BaseboxConfig {
  publicKey: string;
  baseUrl: string | null;
}

/** Which From addresses a send may use. */
export interface FromConfig {
  /** Lowercased domains a From address may belong to. */
  domains: string[];
  /** The From address when a send and its template name none. */
  defaultFrom: string;
}

/**
 * The environment, parsed once. A section is null when its variables are unset;
 * a command asks for the sections it needs and the loader refuses when one is
 * missing.
 */
export interface Config {
  host: string;
  port: number;
  publicUrl: string | null;
  databasePath: string;
  /** Lowercased emails allowed to sign in. Empty means nobody. */
  allowedEmails: string[];
  rateLimitPerMinute: number;
  logRetentionDays: number;
  basebox: BaseboxConfig | null;
  from: FromConfig | null;
  smtp: SmtpConfig | null;
}

/** A section of the configuration a command can require. */
export type ConfigSection = "basebox" | "from" | "smtp";
