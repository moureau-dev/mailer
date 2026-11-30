import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "../../platform/db";
import { temporaryDb } from "../../platform/db/testing.ts";
import { RateLimiter } from "../../rules/limits";
import {
  MailerError,
  type Email,
  type Rendered,
  type SendMessage,
  type Sender,
  type Template,
  type TemplateInput,
  type TemplateVariable,
  type VariableValues,
} from "../../types";
import type { Renderer } from "../render";
import { MemoryTransport, type OutgoingMessage } from "../smtp";
import { MAX_SUBJECT_LENGTH, send, sendTest, TEST_SUBJECT_PREFIX, type SendDeps, type TemplateDraft } from "./send.ts";

const FROM = { domains: ["example.com"], defaultFrom: "Mailer <noreply@example.com>" };

class FakeRenderer implements Renderer {
  readonly calls: { source: string; props: VariableValues }[] = [];
  failure: MailerError | null = null;

  async render({ source, props }: { source: string; props: VariableValues }): Promise<Rendered> {
    this.calls.push({ source, props: { ...props } });
    if (this.failure !== null) throw this.failure;
    return { html: "<p>" + JSON.stringify(props) + "</p>", text: JSON.stringify(props) };
  }

  close(): void {}
}

describe("send", () => {
  let db: Db;
  let transport: MemoryTransport;
  let renderer: FakeRenderer;
  let deps: SendDeps;

  const user: Sender = { kind: "user", email: "ada@example.com" };
  const cli: Sender = { kind: "cli" };
  const nameVariable: TemplateVariable = { name: "name", type: "string", required: true, sample: "Ada" };

  beforeEach(() => {
    db = temporaryDb();
    transport = new MemoryTransport();
    renderer = new FakeRenderer();
    deps = { db, renderer, transport, from: FROM };
  });

  afterEach(() => {
    db.close();
  });

  function rawMessage(overrides: Partial<SendMessage> = {}): SendMessage {
    return { to: "ada@example.com", subject: "Hello", html: "<p>Hi</p>", ...overrides };
  }

  function templateMessage(overrides: Partial<SendMessage> = {}): SendMessage {
    return { to: "ada@example.com", template: "welcome", ...overrides };
  }

  function createTemplate(overrides: Partial<TemplateInput> = {}): Template {
    return db.templates.create({
      input: {
        slug: "welcome",
        name: "Welcome",
        subject: "Hello",
        source: "export default () => null;",
        variables: [],
        ...overrides,
      },
      by: "ada@example.com",
    });
  }

  function createKey(name: string) {
    return db.apiKeys.create({ name, prefix: `mlr_${name}`, hash: `hash-${name}`, by: "ada@example.com" });
  }

  function sentMessage(): OutgoingMessage {
    const [message] = transport.sent;
    if (message === undefined) throw new Error("the transport received nothing");
    return message;
  }

  function expectNothingLogged(): void {
    expect(transport.sent).toHaveLength(0);
    expect(db.emails.list().total).toBe(0);
  }

  function expectNothingReached(): void {
    expectNothingLogged();
    expect(renderer.calls).toHaveLength(0);
  }

  async function refusal(run: Promise<unknown>): Promise<MailerError> {
    try {
      await run;
    } catch (error) {
      if (error instanceof MailerError) return error;
      throw error;
    }
    throw new Error("expected a MailerError");
  }

  async function expectContentRefusal(message: SendMessage, field: string): Promise<void> {
    const error = await refusal(send({ deps, message, sender: user }));
    expect(error.code).toBe("INVALID_CONTENT");
    expect(error.details).toEqual({ field });
    expectNothingReached();
  }

  describe("raw content", () => {
    test("sends html with the default From and logs a sent row", async () => {
      const row = await send({
        deps,
        sender: user,
        message: rawMessage({
          to: ["ada@example.com", "grace@example.com"],
          cc: "cc@example.com",
          bcc: ["bcc@example.com"],
          html: "<p>Hello</p>",
        }),
      });

      expect(sentMessage()).toEqual({
        from: "Mailer <noreply@example.com>",
        to: ["ada@example.com", "grace@example.com"],
        cc: ["cc@example.com"],
        bcc: ["bcc@example.com"],
        subject: "Hello",
        html: "<p>Hello</p>",
      });
      expect(row).toMatchObject({
        status: "sent",
        messageId: "memory-1",
        fromAddress: "Mailer <noreply@example.com>",
        subject: "Hello",
        templateSlug: null,
        error: null,
      });
      expect(db.emails.get(row.id)?.messageId).toBe("memory-1");
    });

    test("sends text only without an html part", async () => {
      await send({ deps, sender: user, message: rawMessage({ html: undefined, text: "Plain" }) });

      const sent = sentMessage();
      expect(sent.text).toBe("Plain");
      expect("html" in sent).toBe(false);
    });

    test("sends both parts when both are given", async () => {
      await send({ deps, sender: user, message: rawMessage({ html: "<p>Rich</p>", text: "Plain" }) });

      const sent = sentMessage();
      expect(sent.html).toBe("<p>Rich</p>");
      expect(sent.text).toBe("Plain");
    });
  });

  describe("templates", () => {
    test("renders with the checked values and logs the slug", async () => {
      const template = createTemplate({ subject: "Hello {{name}}", variables: [nameVariable] });

      const row = await send({
        deps,
        sender: user,
        message: templateMessage({ variables: { name: "Grace" } }),
      });

      expect(renderer.calls).toHaveLength(1);
      expect(renderer.calls[0]?.source).toBe(template.source);
      expect(renderer.calls[0]?.props).toEqual({ name: "Grace" });

      const sent = sentMessage();
      expect(sent.subject).toBe("Hello Grace");
      expect(sent.html).toBe("<p>" + JSON.stringify({ name: "Grace" }) + "</p>");
      expect(sent.text).toBe(JSON.stringify({ name: "Grace" }));
      expect(row.templateSlug).toBe("welcome");
    });

    test("lets the message subject replace the template subject", async () => {
      createTemplate({ subject: "Hello {{name}}", variables: [nameVariable] });

      await send({
        deps,
        sender: user,
        message: templateMessage({ subject: " Custom subject ", variables: { name: "Grace" } }),
      });

      expect(sentMessage().subject).toBe("Custom subject");
      expect(renderer.calls).toHaveLength(1);
    });

    test("refuses an unknown template", async () => {
      const error = await refusal(send({ deps, sender: user, message: templateMessage({ template: "missing" }) }));

      expect(error.code).toBe("TEMPLATE_NOT_FOUND");
      expect(error.details).toEqual({ slug: "missing" });
      expectNothingReached();
    });

    test("refuses a missing required variable", async () => {
      createTemplate({ variables: [nameVariable] });

      const error = await refusal(send({ deps, sender: user, message: templateMessage() }));

      expect(error.code).toBe("MISSING_VARIABLE");
      expect(error.details).toEqual({ variable: "name" });
      expectNothingReached();
    });

    test("refuses an unknown variable", async () => {
      createTemplate();

      const error = await refusal(
        send({ deps, sender: user, message: templateMessage({ variables: { extra: "x" } }) }),
      );

      expect(error.code).toBe("UNKNOWN_VARIABLE");
      expect(error.details).toEqual({ variable: "extra" });
      expectNothingReached();
    });
  });

  describe("From", () => {
    test("prefers the message From over the template and the default", async () => {
      createTemplate({ fromAddress: "Team <team@example.com>" });

      await send({
        deps,
        sender: user,
        message: templateMessage({ from: "Support <support@example.com>" }),
      });

      expect(sentMessage().from).toBe("Support <support@example.com>");
    });

    test("falls back to the template From", async () => {
      createTemplate({ fromAddress: "Team <team@example.com>" });

      const row = await send({ deps, sender: user, message: templateMessage() });

      expect(sentMessage().from).toBe("Team <team@example.com>");
      expect(row.fromAddress).toBe("Team <team@example.com>");
    });

    test("falls back to the instance default", async () => {
      await send({ deps, sender: user, message: rawMessage() });

      expect(sentMessage().from).toBe("Mailer <noreply@example.com>");
    });

    test("refuses a message From outside the allowed domains", async () => {
      const error = await refusal(
        send({ deps, sender: user, message: rawMessage({ from: "bad@elsewhere.com" }) }),
      );

      expect(error.code).toBe("INVALID_FROM_DOMAIN");
      expectNothingReached();
    });

    test("refuses a template From outside the allowed domains", async () => {
      createTemplate({ fromAddress: "bad@elsewhere.com" });

      const error = await refusal(send({ deps, sender: user, message: templateMessage() }));

      expect(error.code).toBe("INVALID_FROM_DOMAIN");
      expectNothingReached();
    });
  });

  describe("Reply-To", () => {
    test("passes a normalised Reply-To", async () => {
      await send({ deps, sender: user, message: rawMessage({ replyTo: "Support <HELP@Example.com>" }) });

      expect(sentMessage().replyTo).toBe("Support <help@example.com>");
    });

    test("leaves Reply-To out when it is not given", async () => {
      await send({ deps, sender: user, message: rawMessage() });

      expect("replyTo" in sentMessage()).toBe(false);
    });
  });

  describe("content shape", () => {
    test("refuses a template together with html", async () => {
      await expectContentRefusal(rawMessage({ template: "welcome" }), "template");
    });

    test("refuses a template together with text", async () => {
      await expectContentRefusal(rawMessage({ template: "welcome", html: undefined, text: "Hi" }), "template");
    });

    test("refuses a send with neither a template nor raw content", async () => {
      await expectContentRefusal({ to: "ada@example.com" }, "template");
    });

    test("refuses empty html", async () => {
      await expectContentRefusal(rawMessage({ html: "" }), "html");
    });

    test("refuses non-string html", async () => {
      await expectContentRefusal(rawMessage({ html: 42 as unknown as string }), "html");
    });

    test("refuses empty text", async () => {
      await expectContentRefusal(rawMessage({ html: undefined, text: "" }), "text");
    });

    test("refuses non-string text", async () => {
      await expectContentRefusal(rawMessage({ text: 42 as unknown as string }), "text");
    });

    test("refuses raw content without a subject", async () => {
      await expectContentRefusal({ to: "ada@example.com", html: "<p>Hi</p>" }, "subject");
    });

    test("refuses a raw subject that is blank", async () => {
      await expectContentRefusal(rawMessage({ subject: "   " }), "subject");
    });

    test("refuses variables without a template", async () => {
      await expectContentRefusal(rawMessage({ variables: { name: "Ada" } }), "variables");
    });
  });

  describe("recipients", () => {
    test("refuses a bad recipient", async () => {
      const error = await refusal(send({ deps, sender: user, message: rawMessage({ to: "not-an-address" }) }));

      expect(error.code).toBe("INVALID_ADDRESS");
      expectNothingReached();
    });

    test("refuses more than the recipient cap", async () => {
      const to = Array.from({ length: 51 }, (_, index) => `user${index}@example.com`);

      const error = await refusal(send({ deps, sender: user, message: rawMessage({ to }) }));

      expect(error.code).toBe("TOO_MANY_RECIPIENTS");
      expectNothingReached();
    });
  });

  describe("subject", () => {
    test("refuses a subject with a line break", async () => {
      const error = await refusal(
        send({ deps, sender: user, message: rawMessage({ subject: "Hello\r\nBcc: x@example.com" }) }),
      );

      expect(error.code).toBe("INVALID_CONTENT");
      expect(error.details).toEqual({ field: "subject" });
      expectNothingReached();
    });

    test("refuses a subject longer than the maximum", async () => {
      const error = await refusal(
        send({
          deps,
          sender: user,
          message: rawMessage({ subject: "a".repeat(MAX_SUBJECT_LENGTH + 1) }),
        }),
      );

      expect(error.code).toBe("INVALID_CONTENT");
      expect(error.details).toEqual({ field: "subject" });
      expectNothingReached();
    });
  });

  describe("rate limit", () => {
    test("limits a key's third send without reaching the renderer", async () => {
      createTemplate();
      const key = createKey("limited");
      const limiter = new RateLimiter({ limit: 2, now: () => 0 });
      const limited: SendDeps = { ...deps, limiter };
      const sender: Sender = { kind: "key", keyId: key.id, keyName: key.name };

      await send({ deps: limited, sender, message: templateMessage() });
      await send({ deps: limited, sender, message: templateMessage() });
      const error = await refusal(send({ deps: limited, sender, message: templateMessage() }));

      expect(error.code).toBe("RATE_LIMITED");
      expect(renderer.calls).toHaveLength(2);
      expect(transport.sent).toHaveLength(2);
      expect(db.emails.list().total).toBe(2);
    });

    test("a send a person makes as a key is logged under both, and counts toward the key's limit", async () => {
      createTemplate();
      const key = createKey("shared");
      const limiter = new RateLimiter({ limit: 1, now: () => 0 });
      const limited: SendDeps = { ...deps, limiter };
      const sender: Sender = { kind: "key", keyId: key.id, keyName: key.name, by: "ana@example.com" };

      const email = await send({ deps: limited, sender, message: templateMessage() });
      expect(email).toMatchObject({ apiKeyId: key.id, apiKeyName: "shared", sentBy: "ana@example.com" });

      const error = await refusal(send({ deps: limited, sender, message: templateMessage() }));
      expect(error.code).toBe("RATE_LIMITED");
      expect(transport.sent).toHaveLength(1);
    });

    test("never limits a user sender", async () => {
      const limiter = new RateLimiter({ limit: 1, now: () => 0 });
      const limited: SendDeps = { ...deps, limiter };

      await send({ deps: limited, sender: user, message: rawMessage() });
      await send({ deps: limited, sender: user, message: rawMessage() });

      expect(transport.sent).toHaveLength(2);
    });

    test("never limits a command line sender", async () => {
      const limiter = new RateLimiter({ limit: 1, now: () => 0 });
      const limited: SendDeps = { ...deps, limiter };

      await send({ deps: limited, sender: cli, message: rawMessage() });
      await send({ deps: limited, sender: cli, message: rawMessage() });

      expect(transport.sent).toHaveLength(2);
    });

    test("does not count a request refused before the limit", async () => {
      const key = createKey("limited");
      const limiter = new RateLimiter({ limit: 1, now: () => 0 });
      const limited: SendDeps = { ...deps, limiter };
      const sender: Sender = { kind: "key", keyId: key.id, keyName: key.name };

      const error = await refusal(
        send({ deps: limited, sender, message: rawMessage({ to: "not-an-address" }) }),
      );
      expect(error.code).toBe("INVALID_ADDRESS");

      await send({ deps: limited, sender, message: rawMessage() });

      expect(transport.sent).toHaveLength(1);
      expect(db.emails.list().total).toBe(1);
    });
  });

  describe("failures", () => {
    test("passes a renderer refusal through with nothing sent or logged", async () => {
      createTemplate();
      renderer.failure = new MailerError({ code: "RENDER_FAILED", message: "the template threw" });

      const error = await refusal(send({ deps, sender: user, message: templateMessage() }));

      expect(error.code).toBe("RENDER_FAILED");
      expect(error.message).toBe("the template threw");
      expect(renderer.calls).toHaveLength(1);
      expectNothingLogged();
    });

    test("logs a failed row when the relay rejects and throws RELAY_REJECTED with its id", async () => {
      transport.failure = "the relay rejected the message";

      const error = await refusal(send({ deps, sender: user, message: rawMessage() }));

      expect(error.code).toBe("RELAY_REJECTED");
      expect(error.message).toBe("the relay rejected the message");
      const emailId = error.details.emailId;
      expect(typeof emailId).toBe("string");
      const row: Email | null = db.emails.get(emailId as string);
      expect(row).toMatchObject({
        status: "failed",
        messageId: null,
        error: "the relay rejected the message",
      });
      expect(transport.sent).toHaveLength(0);
      expect(db.emails.list().total).toBe(1);
    });
  });

  describe("log", () => {
    test("records a key's id and name with no sentBy", async () => {
      const key = createKey("ci");
      const sender: Sender = { kind: "key", keyId: key.id, keyName: key.name };

      const row = await send({ deps, sender, message: rawMessage() });

      expect(db.emails.get(row.id)).toMatchObject({
        apiKeyId: key.id,
        apiKeyName: key.name,
        sentBy: null,
      });
    });

    test("records the person's email as sentBy", async () => {
      const row = await send({ deps, sender: user, message: rawMessage() });

      expect(db.emails.get(row.id)).toMatchObject({
        apiKeyId: null,
        apiKeyName: null,
        sentBy: "ada@example.com",
      });
    });

    test("records cli as sentBy for the command line", async () => {
      const row = await send({ deps, sender: cli, message: rawMessage() });

      expect(db.emails.get(row.id)).toMatchObject({
        apiKeyId: null,
        apiKeyName: null,
        sentBy: "cli",
      });
    });

    test("records the normalised, deduplicated recipient lists", async () => {
      const row = await send({
        deps,
        sender: user,
        message: rawMessage({
          to: ["ADA@example.com", "ada@example.com", "grace@example.com"],
          cc: ["CC@example.com", "ada@example.com"],
        }),
      });

      const recipients = {
        to: ["ada@example.com", "grace@example.com"],
        cc: ["cc@example.com"],
        bcc: [],
      };
      expect(row.recipients).toEqual(recipients);
      expect(sentMessage().to).toEqual(recipients.to);
      expect(sentMessage().cc).toEqual(recipients.cc);
      expect(sentMessage().bcc).toEqual(recipients.bcc);
    });
  });

  describe("sendTest", () => {
    function draft(overrides: Partial<TemplateDraft> = {}): TemplateDraft {
      return {
        source: "export default () => null;",
        subject: "Hello {{name}}",
        variables: [nameVariable],
        ...overrides,
      };
    }

    test("sends an unsaved draft with its samples, and marks the subject as a test", async () => {
      const email = await sendTest({ deps, draft: draft(), to: "ada@example.com", sender: user });

      expect(db.templates.list()).toEqual([]);
      expect(renderer.calls).toEqual([{ source: "export default () => null;", props: { name: "Ada" } }]);
      expect(sentMessage()).toMatchObject({
        to: ["ada@example.com"],
        subject: "[TEST] Hello Ada",
        html: '<p>{"name":"Ada"}</p>',
        text: '{"name":"Ada"}',
        from: "Mailer <noreply@example.com>",
      });
      expect(email).toMatchObject({ subject: "[TEST] Hello Ada", sentBy: "ada@example.com", templateSlug: null });
    });

    test("uses the values given instead of the samples", async () => {
      await sendTest({ deps, draft: draft(), values: { name: "Grace" }, to: "ada@example.com", sender: user });
      expect(sentMessage().subject).toBe("[TEST] Hello Grace");
      expect(renderer.calls.at(-1)?.props).toEqual({ name: "Grace" });
    });

    test("logs the stored template the draft belongs to", async () => {
      const email = await sendTest({
        deps,
        draft: draft(),
        to: "ada@example.com",
        sender: user,
        templateSlug: "welcome",
      });
      expect(email.templateSlug).toBe("welcome");
    });

    test("sends from the draft's own From address, checked against the allowed domains", async () => {
      await sendTest({
        deps,
        draft: draft({ fromAddress: "News <news@example.com>" }),
        to: "ada@example.com",
        sender: user,
      });
      expect(sentMessage().from).toBe("News <news@example.com>");

      const error = await refusal(
        sendTest({ deps, draft: draft({ fromAddress: "x@elsewhere.org" }), to: "ada@example.com", sender: user }),
      );
      expect(error.code).toBe("INVALID_FROM_DOMAIN");
      expect(transport.sent).toHaveLength(1);
    });

    test("a draft that does not render is refused and nothing is sent or logged", async () => {
      renderer.failure = new MailerError({ code: "RENDER_FAILED", message: "the template does not compile" });
      const error = await refusal(sendTest({ deps, draft: draft(), to: "ada@example.com", sender: user }));

      expect(error.code).toBe("RENDER_FAILED");
      expect(transport.sent).toEqual([]);
      expect(db.emails.list().total).toBe(0);
    });

    test("a value that does not fit its declaration, and a subject naming an undeclared variable, are refused", async () => {
      const wrong = await refusal(
        sendTest({ deps, draft: draft(), values: { name: 7 }, to: "ada@example.com", sender: user }),
      );
      expect(wrong.code).toBe("INVALID_VARIABLE");

      const undeclared = await refusal(
        sendTest({ deps, draft: draft({ subject: "Hello {{nobody}}" }), to: "ada@example.com", sender: user }),
      );
      expect(undeclared.code).toBe("UNDECLARED_PLACEHOLDER");
      expect(transport.sent).toEqual([]);
    });

    test("an empty subject is refused", async () => {
      const error = await refusal(
        sendTest({ deps, draft: draft({ subject: "   " }), to: "ada@example.com", sender: user }),
      );
      expect(error.code).toBe("INVALID_CONTENT");
      expect(error.details).toMatchObject({ field: "subject" });
    });

    test("a subject at the limit keeps the prefix and loses its end", async () => {
      const long = "x".repeat(MAX_SUBJECT_LENGTH);
      await sendTest({ deps, draft: draft({ subject: long }), to: "ada@example.com", sender: user });

      const subject = sentMessage().subject;
      expect(subject).toHaveLength(MAX_SUBJECT_LENGTH);
      expect(subject.startsWith(TEST_SUBJECT_PREFIX)).toBe(true);
    });

    test("sent as a key, it is logged under the key and the person and counts toward the key's limit", async () => {
      const key = createKey("shared");
      const limited: SendDeps = { ...deps, limiter: new RateLimiter({ limit: 1, now: () => 0 }) };
      const sender: Sender = { kind: "key", keyId: key.id, keyName: key.name, by: "ada@example.com" };

      const email = await sendTest({ deps: limited, draft: draft(), to: "ada@example.com", sender });
      expect(email).toMatchObject({ apiKeyId: key.id, apiKeyName: "shared", sentBy: "ada@example.com" });

      const error = await refusal(sendTest({ deps: limited, draft: draft(), to: "ada@example.com", sender }));
      expect(error.code).toBe("RATE_LIMITED");
      expect(transport.sent).toHaveLength(1);
    });
  });
});
