import type { Auth } from "@mailer/core/platform/auth";
import type { Db } from "@mailer/core/platform/db";
import type { Renderer } from "@mailer/core/mail/render";
import type { Transport } from "@mailer/core/mail/smtp";
import type { RateLimiter } from "@mailer/core/rules/limits";
import type { Storage } from "@mailer/core/platform/storage";
import type { BaseboxConfig, FromConfig } from "@mailer/core/types";

/** Where the files the server hands out live. */
export interface SitePaths {
  /** The built landing: `packages/landing/dist`. */
  landing: string;
  /** The built client: `packages/client/dist`. */
  client: string;
  /** The AI reference guide served at /llms.txt. */
  llms: string;
}

/**
 * Everything the server is built from. Startup makes the real ones; a test
 * passes a temporary database, a fake verifier, an in-memory transport and an
 * in-memory storage.
 */
export interface ServerDeps {
  db: Db;
  auth: Auth;
  renderer: Renderer;
  transport: Transport;
  /** Where the gallery's files live. */
  storage: Storage;
  /** Applied to sends made with an API key. */
  limiter: RateLimiter;
  /** The Basebox project the browser signs in through. */
  basebox: BaseboxConfig;
  /** Which From addresses a send may use. */
  from: FromConfig;
  paths: SitePaths;
}
