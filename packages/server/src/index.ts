import { startServer } from "./server.ts";

const USAGE = "usage: mailer <serve>";

/** The command line: `bun run packages/server/src/index.ts <command>`. */
async function main(): Promise<number> {
  const command = Bun.argv[2] ?? "serve";
  switch (command) {
    case "serve": {
      const host = process.env.HOST || "0.0.0.0";
      const port = Number(process.env.PORT || 8787);
      const server = startServer({ host, port });
      console.log(`mailer listening on http://${server.hostname}:${server.port}`);
      return new Promise<number>((resolve) => {
        const stop = () => {
          void server.stop().then(() => resolve(0));
        };
        process.once("SIGINT", stop);
        process.once("SIGTERM", stop);
      });
    }
    default:
      console.error(USAGE);
      return 2;
  }
}

process.exitCode = await main();
