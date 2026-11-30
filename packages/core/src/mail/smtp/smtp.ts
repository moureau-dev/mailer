import nodemailer, { type SendMailOptions } from "nodemailer";
import type { Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { MailerError } from "../../types";
import type { SmtpConfig } from "../../types";

/** One message, ready for the relay. Addresses in `to`, `cc` and `bcc` are bare. */
export interface OutgoingMessage {
  /** A header value: `a@b.co` or `Name <a@b.co>`. */
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  replyTo?: string;
  subject: string;
  html?: string;
  text?: string;
}

/** What the relay answered. */
export interface SendReceipt {
  /** The id the relay gave the message, without angle brackets, or null. */
  messageId: string | null;
}

/** Something that hands a message to a relay. */
export interface Transport {
  send(message: OutgoingMessage): Promise<SendReceipt>;
  close(): void;
}

/** The nodemailer options for a relay. */
export function transportOptions(smtp: SmtpConfig): SMTPTransport.Options {
  return {
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    ignoreTLS: smtp.ignoreTls,
    ...(smtp.user !== null && smtp.pass !== null
      ? { auth: { user: smtp.user, pass: smtp.pass } }
      : {}),
    pool: true,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  };
}

/** A transport over a nodemailer transporter. */
export function wrapTransporter(transporter: Transporter): Transport {
  return {
    async send(message: OutgoingMessage): Promise<SendReceipt> {
      const mail: SendMailOptions = {
        from: message.from,
        to: message.to,
        subject: message.subject,
      };
      if (message.cc.length > 0) mail.cc = message.cc;
      if (message.bcc.length > 0) mail.bcc = message.bcc;
      if (message.replyTo !== undefined) mail.replyTo = message.replyTo;
      if (message.html !== undefined) mail.html = message.html;
      if (message.text !== undefined) mail.text = message.text;

      let info: { messageId?: unknown };
      try {
        info = await transporter.sendMail(mail);
      } catch (error) {
        throw relayError(error);
      }

      const raw = info.messageId;
      if (typeof raw !== "string" || raw.length === 0) {
        return { messageId: null };
      }
      const messageId =
        raw.startsWith("<") && raw.endsWith(">") ? raw.slice(1, -1) : raw;
      return { messageId };
    },
    close(): void {
      transporter.close();
    },
  };
}

/** A transport to the configured relay. */
export function createTransport(smtp: SmtpConfig): Transport {
  return wrapTransporter(nodemailer.createTransport(transportOptions(smtp)));
}

/** A transport that keeps what it is given, for tests. */
export class MemoryTransport implements Transport {
  /** Every message sent so far, oldest first. */
  readonly sent: OutgoingMessage[] = [];
  /** When set, the next sends fail with this message instead of being kept. */
  failure: string | null;

  private sequence = 0;

  constructor(options?: { failure?: string }) {
    this.failure = options?.failure ?? null;
  }

  async send(message: OutgoingMessage): Promise<SendReceipt> {
    if (this.failure !== null) {
      throw new MailerError({ code: "RELAY_REJECTED", message: this.failure });
    }
    this.sent.push(copyMessage(message));
    this.sequence += 1;
    return { messageId: `memory-${this.sequence}` };
  }

  close(): void {}
}

function copyMessage(message: OutgoingMessage): OutgoingMessage {
  return {
    ...message,
    to: [...message.to],
    cc: [...message.cc],
    bcc: [...message.bcc],
  };
}

function relayError(error: unknown): MailerError {
  const message = error instanceof Error ? error.message : String(error);
  const responseCode =
    typeof error === "object" && error !== null && "responseCode" in error
      ? error.responseCode
      : undefined;
  return new MailerError({
    code: "RELAY_REJECTED",
    message,
    details: typeof responseCode === "number" ? { responseCode } : {},
  });
}
