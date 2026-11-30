/**
 * Every environment variable the mailer reads. All optional: a missing one
 * falls back to a default or turns a section off, and `loadConfig` reports the
 * ones that keep it from starting.
 */
declare namespace NodeJS {
  interface ProcessEnv {
    /** Where the server listens. Defaults to 0.0.0.0. */
    HOST?: string;
    /** The port the server listens on. Defaults to 8787. */
    PORT?: string;
    /** The instance's own address, used in links. */
    PUBLIC_URL?: string;
    /** The SQLite file. Defaults to ./data/mailer.sqlite. */
    DATABASE_PATH?: string;
    /** A folder of *.up.sql files, when the migrations are packaged elsewhere. */
    MIGRATIONS_DIR?: string;

    /** Basebox project key. Public by design: the browser needs it to sign in. */
    BB_ANON_KEY?: string;
    /** Another Basebox environment than the default. */
    BASEBOX_URL?: string;
    /** Comma-separated emails allowed to sign in. Unset or empty means nobody. */
    MAILER_ALLOWED_EMAILS?: string;

    /** Comma-separated domains a From address may use. */
    MAILER_FROM_DOMAINS?: string;
    /** The From address when a send and its template name none. */
    MAILER_DEFAULT_FROM?: string;

    /** The SMTP relay's host. */
    SMTP_HOST?: string;
    /** The SMTP relay's port. Defaults to 587. */
    SMTP_PORT?: string;
    /** Skip STARTTLS, for a relay on a trusted network. */
    SMTP_IGNORE_TLS?: string;
    /** The relay login, set together with SMTP_PASS. */
    SMTP_USER?: string;
    /** The relay password, set together with SMTP_USER. */
    SMTP_PASS?: string;

    /** Sends allowed per API key per minute. Defaults to 60. */
    MAILER_RATE_LIMIT_PER_MINUTE?: string;
    /** Age, in days, at which rows of the send log are deleted. Defaults to 90. */
    MAILER_LOG_RETENTION_DAYS?: string;
  }
}
