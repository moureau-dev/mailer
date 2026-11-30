import { readFileSync } from "node:fs";
import { Elysia } from "elysia";
import { MailerError } from "@mailer/core/types";
import type { ServerDeps } from "../../types.ts";

const HEADERS = {
  "content-type": "text/plain; charset=utf-8",
  "cache-control": "public, max-age=300",
} as const;

function readText(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    throw new MailerError({ code: "NOT_FOUND", message: "not found" });
  }
}

/**
 * The AI reference guide. Its file is read on the first request and kept for
 * later ones; a miss is not cached, so a file that appears later is served.
 */
export function handlers({ paths }: ServerDeps) {
  let text: string | null = null;
  return new Elysia().get("/llms.txt", () => {
    if (text === null) text = readText(paths.llms);
    return new Response(text, { headers: HEADERS });
  });
}
