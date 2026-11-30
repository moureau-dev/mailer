import { createApp } from "./app.ts";

/** Starts the HTTP server and returns it. */
export function startServer({ host, port }: { host: string; port: number }) {
  const app = createApp();
  const server = Bun.serve({ hostname: host, port, fetch: app.fetch });
  return server;
}
