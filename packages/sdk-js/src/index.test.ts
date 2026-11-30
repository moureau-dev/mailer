import { describe, expect, test } from "bun:test";
import { createKey } from "../../core/src/mail/keys";
import { createApp } from "../../server/src/app.ts";
import { ANA, testDeps, type TestDeps } from "../../server/src/testing.ts";
import {
  DEFAULT_BASE_URL,
  Mailer,
  MailerApiError,
  MailerConfigError,
  type MailerOptions,
  type MailerResult,
  type SentEmail,
} from "./index";

const GOOD_KEY = `mlr_${"a".repeat(43)}`;

const EMAIL_ROW: SentEmail = {
  id: "email-1",
  apiKeyId: null,
  apiKeyName: null,
  sentBy: null,
  templateSlug: null,
  fromAddress: "noreply@example.com",
  recipients: { to: ["ada@example.com"], cc: [], bcc: [] },
  subject: "Hello",
  status: "sent",
  error: null,
  messageId: null,
  createdAt: 0,
};

function server() {
  const deps = testDeps();
  const app = createApp(deps);
  const issued = createKey({ db: deps.db, name: "ci", by: ANA.email });
  const mailer = new Mailer({
    apiKey: issued.secret,
    baseUrl: "http://mailer.test",
    fetch: (input, init) => app.handle(new Request(input, init)),
  });
  return { deps, app, key: issued.key, secret: issued.secret, mailer };
}

function recordingFetch() {
  const calls: { url: string; headers: Headers }[] = [];
  const fetch = async (
    input: Request | string | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    calls.push({ url: String(input), headers: new Headers(init?.headers) });
    const body = init?.method === "POST" ? { id: "email-1" } : { email: EMAIL_ROW };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { calls, fetch };
}

function storeTemplate(deps: TestDeps) {
  return deps.db.templates.create({
    input: {
      slug: "welcome",
      name: "Welcome",
      subject: "Hello {{name}}",
      source: "export default function Welcome({ name }) { return <p>{name}</p>; }",
      variables: [{ name: "name", type: "string", required: true, sample: "Ada" }],
    },
    by: ANA.email,
  });
}

function expectOneSided<T>(result: MailerResult<T>): void {
  expect(result.data === null).not.toBe(result.error === null);
}

function expectData<T>(result: MailerResult<T>): T {
  expectOneSided(result);
  if (result.data === null) throw new Error("expected data");
  return result.data;
}

function expectError(result: MailerResult<unknown>): MailerApiError {
  expectOneSided(result);
  if (result.error === null) throw new Error("expected an error");
  return result.error;
}

function expectNoLeak({ error, secret }: { error: MailerApiError; secret: string }): void {
  expect(JSON.stringify({ message: error.message, details: error.details })).not.toContain(secret);
}

function expectConfigError(options: Partial<MailerOptions>): void {
  expect(() => new Mailer(options as MailerOptions)).toThrow(MailerConfigError);
}

function rawMessage(overrides: Record<string, unknown> = {}) {
  return {
    to: "ada@example.com",
    subject: "Hello",
    html: "<p>hi</p>",
    ...overrides,
  };
}

describe("the Mailer constructor", () => {
  test("accepts a good key", () => {
    const mailer = new Mailer({ apiKey: GOOD_KEY });
    expect(typeof mailer.emails.send).toBe("function");
    expect(typeof mailer.emails.get).toBe("function");
  });

  test("throws MailerConfigError when the key is missing", () => {
    expectConfigError({});
  });

  test("throws MailerConfigError when the key is empty", () => {
    expectConfigError({ apiKey: "" });
  });

  test("throws MailerConfigError when the key lacks the mlr_ prefix", () => {
    expectConfigError({ apiKey: "bb_secret_key" });
  });

  test("throws MailerConfigError for a baseUrl that is not http or https", () => {
    expectConfigError({ apiKey: GOOD_KEY, baseUrl: "ftp://x" });
  });

  test("throws MailerConfigError for a baseUrl that is not a URL", () => {
    expectConfigError({ apiKey: GOOD_KEY, baseUrl: "not a url" });
  });

  test("removes a trailing slash from baseUrl", async () => {
    const recording = recordingFetch();
    const mailer = new Mailer({
      apiKey: GOOD_KEY,
      baseUrl: "https://mailer.test/",
      fetch: recording.fetch,
    });
    expectData(await mailer.emails.send(rawMessage()));
    expect(recording.calls[0]?.url).toBe("https://mailer.test/v1/emails");
  });

  test("uses DEFAULT_BASE_URL when no baseUrl is given", async () => {
    const recording = recordingFetch();
    const mailer = new Mailer({ apiKey: GOOD_KEY, fetch: recording.fetch });
    expectData(await mailer.emails.send(rawMessage()));
    expect(recording.calls[0]?.url).toBe(`${DEFAULT_BASE_URL}/v1/emails`);
  });

  test("sends the bearer header on every request", async () => {
    const recording = recordingFetch();
    const mailer = new Mailer({ apiKey: GOOD_KEY, fetch: recording.fetch });
    expectData(await mailer.emails.send(rawMessage()));
    expectData(await mailer.emails.get("email-1"));
    expect(recording.calls).toHaveLength(2);
    for (const call of recording.calls) {
      expect(call.headers.get("authorization")).toBe(`Bearer ${GOOD_KEY}`);
    }
  });
});

describe("the emails API", () => {
  test("sends raw HTML and returns the id", async () => {
    const { deps, mailer } = server();
    const data = expectData(await mailer.emails.send(rawMessage()));
    expect(typeof data.id).toBe("string");
    expect(deps.transport.sent).toHaveLength(1);
    expect(deps.transport.sent[0]).toMatchObject({
      to: ["ada@example.com"],
      subject: "Hello",
      html: "<p>hi</p>",
    });
  });

  test("sends a template rendered with its variables", async () => {
    const { deps, mailer } = server();
    const template = storeTemplate(deps);
    const data = expectData(
      await mailer.emails.send({
        to: "ada@example.com",
        template: "welcome",
        variables: { name: "Ada" },
      }),
    );
    expect(typeof data.id).toBe("string");
    expect(deps.renderer.calls).toHaveLength(1);
    expect(deps.renderer.calls[0]).toEqual({ source: template.source, props: { name: "Ada" } });
    expect(deps.transport.sent[0]?.subject).toBe("Hello Ada");
  });

  test("reads one row with its status and recipients", async () => {
    const { mailer } = server();
    const sent = expectData(
      await mailer.emails.send({
        to: ["ada@example.com"],
        cc: "grace@example.com",
        bcc: ["ken@example.com"],
        subject: "Hello",
        html: "<p>hi</p>",
      }),
    );
    const email = expectData(await mailer.emails.get(sent.id));
    expect(email.id).toBe(sent.id);
    expect(email.status).toBe("sent");
    expect(email.recipients).toEqual({
      to: ["ada@example.com"],
      cc: ["grace@example.com"],
      bcc: ["ken@example.com"],
    });
  });
});

describe("refusals", () => {
  test("an unknown template is TEMPLATE_NOT_FOUND at 404", async () => {
    const { mailer, secret } = server();
    const error = expectError(
      await mailer.emails.send({ to: "ada@example.com", template: "missing" }),
    );
    expect(error).toBeInstanceOf(MailerApiError);
    expect(error.code).toBe("TEMPLATE_NOT_FOUND");
    expect(error.status).toBe(404);
    expectNoLeak({ error, secret });
  });

  test("a missing variable is MISSING_VARIABLE with its name", async () => {
    const { deps, mailer, secret } = server();
    storeTemplate(deps);
    const error = expectError(
      await mailer.emails.send({ to: "ada@example.com", template: "welcome" }),
    );
    expect(error.code).toBe("MISSING_VARIABLE");
    expect(error.status).toBe(422);
    expect(error.details.variable).toBe("name");
    expectNoLeak({ error, secret });
  });

  test("a From outside the allowed domain is INVALID_FROM_DOMAIN", async () => {
    const { mailer, secret } = server();
    const error = expectError(
      await mailer.emails.send(rawMessage({ from: "someone@elsewhere.test" })),
    );
    expect(error.code).toBe("INVALID_FROM_DOMAIN");
    expect(error.status).toBe(422);
    expectNoLeak({ error, secret });
  });

  test("a key that was never issued is INVALID_API_KEY at 401", async () => {
    const deps = testDeps();
    const app = createApp(deps);
    const neverIssued = `mlr_${"b".repeat(43)}`;
    const mailer = new Mailer({
      apiKey: neverIssued,
      baseUrl: "http://mailer.test",
      fetch: (input, init) => app.handle(new Request(input, init)),
    });
    const error = expectError(await mailer.emails.send(rawMessage()));
    expect(error.code).toBe("INVALID_API_KEY");
    expect(error.status).toBe(401);
    expectNoLeak({ error, secret: neverIssued });
  });

  test("the fourth send in a minute is RATE_LIMITED with a retry", async () => {
    const { deps, mailer, secret } = server();
    for (let index = 0; index < 3; index += 1) {
      expectData(await mailer.emails.send(rawMessage()));
    }
    const error = expectError(await mailer.emails.send(rawMessage()));
    expect(error.code).toBe("RATE_LIMITED");
    expect(error.status).toBe(429);
    expect(typeof error.details.retryAfterSeconds).toBe("number");
    expect(deps.transport.sent).toHaveLength(3);
    expectNoLeak({ error, secret });
  });

  test("a relay refusal is RELAY_REJECTED with the failed row id", async () => {
    const { deps, mailer, secret } = server();
    deps.transport.failure = "relay said no";
    const error = expectError(await mailer.emails.send(rawMessage()));
    expect(error.code).toBe("RELAY_REJECTED");
    expect(error.status).toBe(502);
    expect(typeof error.details.emailId).toBe("string");
    expectNoLeak({ error, secret });
  });

  test("a rejected fetch is UNKNOWN at status 0 with its message", async () => {
    const mailer = new Mailer({
      apiKey: GOOD_KEY,
      fetch: async () => {
        throw new Error("the network is down");
      },
    });
    const error = expectError(await mailer.emails.send(rawMessage()));
    expect(error.code).toBe("UNKNOWN");
    expect(error.status).toBe(0);
    expect(error.message).toBe("the network is down");
    expectNoLeak({ error, secret: GOOD_KEY });
  });

  test("an HTML answer that is not the server shape is UNKNOWN at its status", async () => {
    const mailer = new Mailer({
      apiKey: GOOD_KEY,
      fetch: async () =>
        new Response("<html>bad gateway</html>", {
          status: 502,
          headers: { "content-type": "text/html" },
        }),
    });
    const error = expectError(await mailer.emails.send(rawMessage()));
    expect(error.code).toBe("UNKNOWN");
    expect(error.status).toBe(502);
    expectNoLeak({ error, secret: GOOD_KEY });
  });

  test("a 200 HTML answer that is not the server shape is UNKNOWN at its status", async () => {
    const mailer = new Mailer({
      apiKey: GOOD_KEY,
      fetch: async () =>
        new Response("<html>a proxy did this</html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    });
    const error = expectError(await mailer.emails.send(rawMessage()));
    expect(error.code).toBe("UNKNOWN");
    expect(error.status).toBe(200);
    expectNoLeak({ error, secret: GOOD_KEY });
  });

  test("get with an empty id makes no request and is VALIDATION", async () => {
    const recording = recordingFetch();
    const mailer = new Mailer({ apiKey: GOOD_KEY, fetch: recording.fetch });
    const error = expectError(await mailer.emails.get(""));
    expect(error.code).toBe("VALIDATION");
    expect(error.status).toBe(0);
    expect(recording.calls).toHaveLength(0);
    expectNoLeak({ error, secret: GOOD_KEY });
  });

  test("another key's email is EMAIL_NOT_FOUND", async () => {
    const { deps, app, mailer, secret } = server();
    const sent = expectData(await mailer.emails.send(rawMessage()));
    const other = createKey({ db: deps.db, name: "other", by: ANA.email });
    const otherMailer = new Mailer({
      apiKey: other.secret,
      baseUrl: "http://mailer.test",
      fetch: (input, init) => app.handle(new Request(input, init)),
    });
    const error = expectError(await otherMailer.emails.get(sent.id));
    expect(error.code).toBe("EMAIL_NOT_FOUND");
    expect(error.status).toBe(404);
    expectNoLeak({ error, secret: other.secret });
    expectNoLeak({ error, secret });
  });
});
