import { ConfigError, loadConfig } from "@mailer/core/platform/config";
import { runCommand } from "./cli";
import { startServer } from "./server.ts";

/** Starts the server and resolves with an exit code once it is told to stop. */
async function serve(): Promise<number> {
  const config = loadConfig({ needs: ["basebox", "from", "smtp"] });
  const server = startServer({ config });
  console.log(`mailer listening on http://${server.hostname}:${server.port}`);
  if (config.allowedEmails.length === 0) {
    console.warn("MAILER_ALLOWED_EMAILS is empty: nobody can sign in to the dashboard");
  }
  const { promise, resolve } = Promise.withResolvers<number>();
  const stop = () => {
    void server.stop().then(() => resolve(0));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  return promise;
}

/**
 * The command line: `bun run packages/server/src/index.ts <command>`. With no
 * command it serves. Everything but `serve` is a thin call into core and runs
 * without the server.
 */
async function main(): Promise<number> {
  const argv = Bun.argv.slice(2);
  if (argv.length > 0 && argv[0] !== "serve") return runCommand({ argv });
  try {
    return await serve();
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`error: ${error.message}`);
    return 1;
  }
}

process.exitCode = await main();
