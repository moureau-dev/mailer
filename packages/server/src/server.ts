import { join } from "node:path";
import { prune } from "@mailer/core/mail/history";
import { prunePendingUploads } from "@mailer/core/mail/images";
import { createRenderer } from "@mailer/core/mail/render";
import { createTransport } from "@mailer/core/mail/smtp";
import { Auth, baseboxVerifier, type VerifySession } from "@mailer/core/platform/auth";
import { ConfigError } from "@mailer/core/platform/config";
import { Db } from "@mailer/core/platform/db";
import { baseboxStorage } from "@mailer/core/platform/storage";
import { assertFromAllowed } from "@mailer/core/rules/addresses";
import { RateLimiter } from "@mailer/core/rules/limits";
import type { Config } from "@mailer/core/types";
import { isMailerError } from "@mailer/core/types";
import { createApp } from "./app.ts";
import type { ServerDeps, SitePaths } from "./types.ts";

/** How often the send log and the session cache are cleaned up, in milliseconds. */
const PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000;

const PACKAGES = join(import.meta.dir, "..", "..");

/** Where the built landing, the built client and llms.txt sit in the repository and in the image. */
export function defaultPaths(): SitePaths {
  return {
    landing: join(PACKAGES, "landing", "dist"),
    client: join(PACKAGES, "client", "dist"),
    llms: join(PACKAGES, "..", "llms.txt"),
  };
}

/**
 * Builds what the server runs on from the configuration: the database, sign-in
 * through Basebox, the render worker, the relay and the rate limit. It refuses a
 * configuration the server could not send with.
 */
export function buildDeps({ config }: { config: Config }): ServerDeps {
  const { basebox, from, smtp } = config;
  if (!basebox || !from || !smtp) {
    throw new ConfigError({
      message: "the server needs the basebox, from and smtp sections of the configuration",
      variables: [],
    });
  }
  try {
    assertFromAllowed({ from: from.defaultFrom, domains: from.domains });
  } catch (error) {
    if (!isMailerError(error)) throw error;
    throw new ConfigError({
      message: `MAILER_DEFAULT_FROM must be an address at one of MAILER_FROM_DOMAINS: ${error.message}`,
      variables: ["MAILER_DEFAULT_FROM"],
    });
  }

  let verify: VerifySession;
  try {
    verify = baseboxVerifier({ publicKey: basebox.publicKey, baseUrl: basebox.baseUrl });
  } catch (error) {
    // The SDK refuses a key it cannot decode; say which variable that is.
    const reason = error instanceof Error ? error.message : String(error);
    throw new ConfigError({ message: `BB_ANON_KEY is not a usable Basebox key: ${reason}`, variables: ["BB_ANON_KEY"] });
  }

  const db = new Db(config.databasePath);
  return {
    db,
    auth: new Auth({ db, verify, allowedEmails: config.allowedEmails }),
    // Loaded before the first request, with a second one ready to replace it.
    renderer: createRenderer({ standby: true }),
    transport: createTransport(smtp),
    storage: baseboxStorage({ publicKey: basebox.publicKey, baseUrl: basebox.baseUrl }),
    limiter: new RateLimiter({ limit: config.rateLimitPerMinute }),
    basebox,
    from,
    paths: defaultPaths(),
  };
}

/** A running server and the way to stop it. */
export interface RunningServer {
  hostname: string;
  port: number;
  /** Stops listening, then closes the worker, the relay connection and the database. */
  stop: () => Promise<void>;
}

/**
 * Starts the HTTP server. The send log, the session cache and the uploads that
 * were never finished are cleaned up now and once a day.
 */
export function startServer({ config, deps = buildDeps({ config }) }: { config: Config; deps?: ServerDeps }): RunningServer {
  const clean = () => {
    try {
      prune({ db: deps.db, retentionDays: config.logRetentionDays });
      prunePendingUploads({ db: deps.db });
    } catch (error) {
      console.error("the daily clean-up failed", error);
    }
  };
  clean();
  const timer = setInterval(clean, PRUNE_INTERVAL_MS);
  timer.unref();

  const app = createApp(deps);
  const server = Bun.serve({ hostname: config.host, port: config.port, fetch: app.fetch });
  return {
    hostname: server.hostname ?? config.host,
    port: server.port ?? config.port,
    stop: async () => {
      clearInterval(timer);
      await server.stop();
      deps.renderer.close();
      deps.transport.close();
      deps.db.close();
    },
  };
}
