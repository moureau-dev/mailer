import { describe, expect, test } from "bun:test";
import nodemailer, { type SendMailOptions } from "nodemailer";
import type { Transporter } from "nodemailer";
import { isMailerError, MailerError } from "../../types";
import type { SmtpConfig } from "../../types";
import type { OutgoingMessage } from "./smtp.ts";
import {
  createTransport,
  MemoryTransport,
  transportOptions,
  wrapTransporter,
} from "./smtp.ts";

const smtp = (overrides: Partial<SmtpConfig> = {}): SmtpConfig => ({
  host: "smtp.example.com",
  port: 587,
  ignoreTls: false,
  user: null,
  pass: null,
  ...overrides,
});

const message = (overrides: Partial<OutgoingMessage> = {}): OutgoingMessage => ({
  from: "Ana <ana@example.com>",
  to: ["bob@example.com"],
  cc: [],
  bcc: [],
  subject: "Hello",
  ...overrides,
});

function capturingTransporter(received: SendMailOptions[]): Transporter {
  return {
    sendMail: async (mail: SendMailOptions) => {
      received.push(mail);
      return { messageId: "<captured@example.com>" };
    },
    close: () => {},
  } as unknown as Transporter;
}

describe("transportOptions", () => {
  test("carries the host and port over", () => {
    const options = transportOptions(smtp({ host: "relay.test", port: 2525 }));
    expect(options.host).toBe("relay.test");
    expect(options.port).toBe(2525);
  });

  test("secure is true only for port 465", () => {
    expect(transportOptions(smtp({ port: 465 })).secure).toBe(true);
    expect(transportOptions(smtp({ port: 587 })).secure).toBe(false);
    expect(transportOptions(smtp({ port: 25 })).secure).toBe(false);
  });

  test("ignoreTLS follows the config", () => {
    expect(transportOptions(smtp({ ignoreTls: true })).ignoreTLS).toBe(true);
    expect(transportOptions(smtp({ ignoreTls: false })).ignoreTLS).toBe(false);
  });

  test("auth is set when both credentials are present", () => {
    const options = transportOptions(smtp({ user: "ana", pass: "secret" }));
    expect(options.auth).toEqual({ user: "ana", pass: "secret" });
  });

  test("the auth key is absent when the user is null", () => {
    const options = transportOptions(smtp({ user: null, pass: "secret" }));
    expect(options).not.toHaveProperty("auth");
  });

  test("the auth key is absent when the pass is null", () => {
    const options = transportOptions(smtp({ user: "ana", pass: null }));
    expect(options).not.toHaveProperty("auth");
  });

  test("pooling is on", () => {
    expect(transportOptions(smtp()).pool).toBe(true);
  });
});

describe("wrapTransporter", () => {
  test("sends over a json transport and strips the angle brackets from the id", async () => {
    const transport = wrapTransporter(nodemailer.createTransport({ jsonTransport: true }));
    const receipt = await transport.send(message());
    expect(typeof receipt.messageId).toBe("string");
    expect(receipt.messageId?.length).toBeGreaterThan(0);
    expect(receipt.messageId).not.toContain("<");
    expect(receipt.messageId).not.toContain(">");
  });

  test("maps every field onto the sendMail argument", async () => {
    const received: SendMailOptions[] = [];
    await wrapTransporter(capturingTransporter(received)).send(
      message({
        from: "Ana <ana@example.com>",
        to: ["one@example.com", "two@example.com"],
        cc: ["cc@example.com"],
        bcc: ["bcc@example.com"],
        replyTo: "reply@example.com",
        subject: "A subject",
        html: "<p>Hello</p>",
        text: "Hello",
      }),
    );
    expect(received).toEqual([
      {
        from: "Ana <ana@example.com>",
        to: ["one@example.com", "two@example.com"],
        cc: ["cc@example.com"],
        bcc: ["bcc@example.com"],
        replyTo: "reply@example.com",
        subject: "A subject",
        html: "<p>Hello</p>",
        text: "Hello",
      },
    ]);
  });

  test("leaves out empty and undefined optional fields instead of sending empty values", async () => {
    const received: SendMailOptions[] = [];
    await wrapTransporter(capturingTransporter(received)).send(
      message({ cc: [], bcc: [], replyTo: undefined, html: undefined, text: "Plain" }),
    );
    const sent = received[0];
    expect(sent).toBeDefined();
    expect(sent).not.toHaveProperty("cc");
    expect(sent).not.toHaveProperty("bcc");
    expect(sent).not.toHaveProperty("replyTo");
    expect(sent).not.toHaveProperty("html");
    expect(sent?.text).toBe("Plain");
  });

  test("a rejection with a response code becomes RELAY_REJECTED carrying it", async () => {
    const transporter = {
      sendMail: async () => {
        throw Object.assign(new Error("554 rejected"), { responseCode: 554 });
      },
      close: () => {},
    } as unknown as Transporter;

    const error = await wrapTransporter(transporter)
      .send(message())
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(MailerError);
    expect(isMailerError(error, "RELAY_REJECTED")).toBe(true);
    if (!isMailerError(error, "RELAY_REJECTED")) throw new Error("unreachable");
    expect(error.message).toBe("554 rejected");
    expect(error.details).toEqual({ responseCode: 554 });
  });

  test("a rejection without a response code becomes RELAY_REJECTED with no responseCode detail", async () => {
    const transporter = {
      sendMail: async () => {
        throw new Error("connection dropped");
      },
      close: () => {},
    } as unknown as Transporter;

    const error = await wrapTransporter(transporter)
      .send(message())
      .catch((caught: unknown) => caught);

    expect(isMailerError(error, "RELAY_REJECTED")).toBe(true);
    if (!isMailerError(error, "RELAY_REJECTED")) throw new Error("unreachable");
    expect(error.message).toBe("connection dropped");
    expect(error.details).not.toHaveProperty("responseCode");
  });

  test("a reply with no message id gives null", async () => {
    const transporter = {
      sendMail: async () => ({}),
      close: () => {},
    } as unknown as Transporter;
    const receipt = await wrapTransporter(transporter).send(message());
    expect(receipt).toEqual({ messageId: null });
  });

  test("close closes the transporter", () => {
    const closed: string[] = [];
    const transporter = {
      sendMail: async () => ({}),
      close: () => closed.push("closed"),
    } as unknown as Transporter;
    wrapTransporter(transporter).close();
    expect(closed).toEqual(["closed"]);
  });
});

describe("createTransport", () => {
  test("returns a sendable transport without connecting", () => {
    const transport = createTransport(smtp({ host: "host.invalid" }));
    expect(typeof transport.send).toBe("function");
    expect(typeof transport.close).toBe("function");
  });
});

describe("MemoryTransport", () => {
  test("keeps messages in order", async () => {
    const transport = new MemoryTransport();
    await transport.send(message({ subject: "first" }));
    await transport.send(message({ subject: "second" }));
    expect(transport.sent.map((sent) => sent.subject)).toEqual(["first", "second"]);
  });

  test("gives each message a different non-empty id", async () => {
    const transport = new MemoryTransport();
    const first = await transport.send(message());
    const second = await transport.send(message());
    expect(first.messageId).toBeTruthy();
    expect(second.messageId).toBeTruthy();
    expect(first.messageId).not.toBe(second.messageId);
  });

  test("a message mutated after sending keeps its sent copy", async () => {
    const transport = new MemoryTransport();
    const sent = message({ to: ["bob@example.com"], cc: ["cc@example.com"] });
    const snapshot = {
      ...sent,
      to: [...sent.to],
      cc: [...sent.cc],
      bcc: [...sent.bcc],
    };
    await transport.send(sent);

    sent.to.push("late@example.com");
    sent.cc.push("late@example.com");
    sent.bcc.push("late@example.com");
    sent.subject = "Changed";

    expect(transport.sent).toEqual([snapshot]);
  });

  test("with a failure set the send rejects and nothing is kept", async () => {
    const transport = new MemoryTransport({ failure: "relay is down" });
    const error = await transport.send(message()).catch((caught: unknown) => caught);
    expect(isMailerError(error, "RELAY_REJECTED")).toBe(true);
    if (!isMailerError(error, "RELAY_REJECTED")) throw new Error("unreachable");
    expect(error.message).toBe("relay is down");
    expect(transport.sent).toHaveLength(0);
  });

  test("clearing the failure lets sends succeed again", async () => {
    const transport = new MemoryTransport({ failure: "relay is down" });
    await transport.send(message()).catch(() => undefined);
    transport.failure = null;
    await transport.send(message());
    expect(transport.sent).toHaveLength(1);
  });

  test("close keeps the messages", async () => {
    const transport = new MemoryTransport();
    await transport.send(message());
    transport.close();
    expect(transport.sent).toHaveLength(1);
  });
});
