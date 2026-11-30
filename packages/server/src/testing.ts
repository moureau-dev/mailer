import { Elysia, type AnyElysia } from "elysia";
import type { Renderer } from "@mailer/core/mail/render";
import { MemoryTransport } from "@mailer/core/mail/smtp";
import { Auth, type VerifySession } from "@mailer/core/platform/auth";
import { temporaryDb } from "@mailer/core/platform/db";
import { MemoryStorage } from "@mailer/core/platform/storage";
import { RateLimiter } from "@mailer/core/rules/limits";
import type { Rendered, VariableValues } from "@mailer/core/types";
import { MailerError } from "@mailer/core/types";
import { errorShape } from "./middlewares";
import type { ServerDeps } from "./types.ts";

/** The session ids the fake verifier knows, and who they belong to. */
export const SESSIONS = {
  /** On the allowlist. */
  ana: "session-ana",
  /** Signed in with Basebox but not on the allowlist. */
  bob: "session-bob",
} as const;

export const ANA = { id: "user-ana", email: "ana@example.com", name: "Ana" } as const;
export const BOB = { id: "user-bob", email: "bob@example.com", name: "Bob" } as const;

/** A verifier that knows `SESSIONS` and rejects everything else, with no network. */
export const fakeVerifier: VerifySession = async (sessionId) => {
  if (sessionId === SESSIONS.ana) return { ...ANA };
  if (sessionId === SESSIONS.bob) return { ...BOB };
  return null;
};

/**
 * A renderer with no worker behind it. It gives back the props it was handed,
 * and refuses a source that contains the word `BROKEN` the way a template that
 * does not compile is refused.
 */
export class FakeRenderer implements Renderer {
  readonly calls: { source: string; props: VariableValues }[] = [];

  async render({ source, props }: { source: string; props: VariableValues }): Promise<Rendered> {
    this.calls.push({ source, props });
    if (source.includes("BROKEN")) {
      throw new MailerError({ code: "RENDER_FAILED", message: "the template does not compile" });
    }
    return { html: `<p>${JSON.stringify(props)}</p>`, text: JSON.stringify(props) };
  }

  close(): void {}
}

/** What a server test is built from, with the fakes exposed for assertions. */
export interface TestDeps extends ServerDeps {
  transport: MemoryTransport;
  storage: MemoryStorage;
  renderer: FakeRenderer;
  /** The limiter's clock, in milliseconds. Move it by hand. */
  clock: { now: number };
}

/**
 * Everything a handler needs, with nothing real behind it but the database: a
 * fresh SQLite file, the fake verifier with only Ana on the allowlist, an
 * in-memory transport and storage, a fake renderer and a limit of three sends a minute.
 */
export function testDeps(overrides: Partial<ServerDeps> = {}): TestDeps {
  const db = temporaryDb();
  const clock = { now: 0 };
  return {
    db,
    auth: new Auth({ db, verify: fakeVerifier, allowedEmails: [ANA.email] }),
    renderer: new FakeRenderer(),
    transport: new MemoryTransport(),
    storage: new MemoryStorage(),
    limiter: new RateLimiter({ limit: 3, now: () => clock.now }),
    basebox: { publicKey: "bb_anon_test", baseUrl: null },
    from: { domains: ["example.com"], defaultFrom: "Mailer <noreply@example.com>" },
    paths: { landing: "/nonexistent/landing", client: "/nonexistent/client", llms: "/nonexistent/llms.txt" },
    clock,
    ...overrides,
  } as TestDeps;
}

/** One handler module on its own, with the server's error shape, for a test. */
export function mount(plugin: AnyElysia) {
  return new Elysia().use(errorShape({ log: () => undefined })).use(plugin);
}

/** Sends one request to an app without a socket and returns the response. */
export function call(
  app: { handle: (request: Request) => Promise<Response> },
  {
    method = "GET",
    path,
    bearer,
    body,
  }: {
    method?: string;
    path: string;
    /** A session id or an API key, sent as the bearer token. */
    bearer?: string;
    body?: unknown;
  },
): Promise<Response> {
  const headers = new Headers();
  if (bearer !== undefined) headers.set("authorization", `Bearer ${bearer}`);
  if (body !== undefined) headers.set("content-type", "application/json");
  return app.handle(
    new Request(`http://mailer.test${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}
