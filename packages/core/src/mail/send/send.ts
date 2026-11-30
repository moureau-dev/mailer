import type { Db } from "../../platform/db";
import {
  assertFromAllowed,
  assertHeaderSafe,
  formatAddress,
  normalizeRecipients,
  parseAddress,
} from "../../rules/addresses";
import type { RateLimiter } from "../../rules/limits";
import { checkValues, interpolate } from "../../rules/variables";
import {
  isMailerError,
  MailerError,
  type Email,
  type EmailInput,
  type FromConfig,
  type SendMessage,
  type Sender,
  type Template,
  type TemplateVariable,
  type VariableValues,
} from "../../types";
import type { Renderer } from "../render";
import type { OutgoingMessage, SendReceipt, Transport } from "../smtp";
import { previewTemplate } from "../templates";

/** The longest subject a send may have. */
export const MAX_SUBJECT_LENGTH = 255;

/** What a send needs. */
export interface SendDeps {
  db: Db;
  renderer: Renderer;
  transport: Transport;
  from: FromConfig;
  /** Applied to sends from an API key only. Left out, nothing is limited. */
  limiter?: RateLimiter;
}

/** The refusal for content that does not fit the shape of a send. */
function invalidContent({ message, field }: { message: string; field: string }): MailerError {
  return new MailerError({ code: "INVALID_CONTENT", message, details: { field } });
}

/** Refuses a message that has neither a template nor raw content, or both. */
function assertContentShape(message: SendMessage): void {
  const hasTemplate = message.template !== undefined;
  const hasHtml = message.html !== undefined;
  const hasText = message.text !== undefined;

  if (hasTemplate && (hasHtml || hasText)) {
    throw invalidContent({
      message: "a send may use a template or raw content, not both",
      field: "template",
    });
  }

  if (!hasTemplate && !hasHtml && !hasText) {
    throw invalidContent({ message: "a send needs a template or raw content", field: "template" });
  }

  if (hasHtml && (typeof message.html !== "string" || message.html.length === 0)) {
    throw invalidContent({ message: "html must be a non-empty string", field: "html" });
  }

  if (hasText && (typeof message.text !== "string" || message.text.length === 0)) {
    throw invalidContent({ message: "text must be a non-empty string", field: "text" });
  }

  if (!hasTemplate) {
    if (message.subject === undefined || message.subject.trim() === "") {
      throw invalidContent({ message: "raw content needs a subject", field: "subject" });
    }
    if (message.variables !== undefined) {
      throw invalidContent({
        message: "variables are only for template sends",
        field: "variables",
      });
    }
  }
}

/** The subject a send goes out with, interpolated for a template and checked either way. */
function resolveSubject({
  message,
  template,
  values,
}: {
  message: SendMessage;
  template: Template | null;
  values: VariableValues;
}): string {
  let subject: string;
  if (template === null) {
    subject = (message.subject ?? "").trim();
  } else if (message.subject !== undefined && message.subject.trim() !== "") {
    subject = message.subject.trim();
  } else {
    subject = interpolate({ subject: template.subject, values }).trim();
  }

  assertHeaderSafe({ name: "subject", value: subject });

  if (subject.length === 0) {
    throw invalidContent({ message: "the subject must not be empty", field: "subject" });
  }
  if (subject.length > MAX_SUBJECT_LENGTH) {
    throw invalidContent({
      message: `the subject must be at most ${MAX_SUBJECT_LENGTH} characters`,
      field: "subject",
    });
  }

  return subject;
}

/** The log columns that depend on who sent the email. */
function senderFields(sender: Sender): Pick<EmailInput, "apiKeyId" | "apiKeyName" | "sentBy"> {
  if (sender.kind === "key") {
    return { apiKeyId: sender.keyId, apiKeyName: sender.keyName, sentBy: sender.by ?? null };
  }
  if (sender.kind === "user") {
    return { apiKeyId: null, apiKeyName: null, sentBy: sender.email };
  }
  return { apiKeyId: null, apiKeyName: null, sentBy: "cli" };
}

/** What goes to the relay, from the render for a template or the raw content otherwise. */
function outgoingMessage({
  from,
  recipients,
  replyTo,
  subject,
  rendered,
  message,
}: {
  from: string;
  recipients: { to: string[]; cc: string[]; bcc: string[] };
  replyTo: string | undefined;
  subject: string;
  rendered: { html: string; text: string } | null;
  message: SendMessage;
}): OutgoingMessage {
  return {
    from,
    to: recipients.to,
    cc: recipients.cc,
    bcc: recipients.bcc,
    ...(replyTo === undefined ? {} : { replyTo }),
    subject,
    ...(rendered === null
      ? {
          ...(message.html === undefined ? {} : { html: message.html }),
          ...(message.text === undefined ? {} : { text: message.text }),
        }
      : { html: rendered.html, text: rendered.text }),
  };
}

/** Sends one email and returns its row in the log. */
export async function send({
  deps,
  message,
  sender,
  testOf,
}: {
  deps: SendDeps;
  message: SendMessage;
  sender: Sender;
  /** The slug to log raw content under, when it is a test of that template. */
  testOf?: string | null;
}): Promise<Email> {
  assertContentShape(message);

  const recipients = normalizeRecipients({ to: message.to, cc: message.cc, bcc: message.bcc });

  let template: Template | null = null;
  let values: VariableValues = {};
  if (message.template !== undefined) {
    template = deps.db.templates.getBySlug(message.template);
    if (template === null) {
      throw new MailerError({
        code: "TEMPLATE_NOT_FOUND",
        message: `template ${message.template} not found`,
        details: { slug: message.template },
      });
    }
    values = checkValues({ variables: template.variables, values: message.variables ?? {} });
  }

  const fromSource = message.from ?? template?.fromAddress ?? deps.from.defaultFrom;
  const from = formatAddress(assertFromAllowed({ from: fromSource, domains: deps.from.domains }));

  const replyTo = message.replyTo === undefined ? undefined : formatAddress(parseAddress(message.replyTo));

  const subject = resolveSubject({ message, template, values });

  if (sender.kind === "key" && deps.limiter !== undefined) {
    deps.limiter.assert(sender.keyId);
  }

  const rendered = template === null ? null : await deps.renderer.render({ source: template.source, props: values });

  const outgoing = outgoingMessage({ from, recipients, replyTo, subject, rendered, message });

  const log: EmailInput = {
    ...senderFields(sender),
    templateSlug: template?.slug ?? testOf ?? null,
    fromAddress: from,
    recipients,
    subject,
    status: "sent",
    error: null,
    messageId: null,
  };

  let receipt: SendReceipt;
  try {
    receipt = await deps.transport.send(outgoing);
  } catch (error) {
    if (!isMailerError(error, "RELAY_REJECTED")) throw error;
    const row = deps.db.emails.insert({
      email: { ...log, status: "failed", messageId: null, error: error.message },
    });
    throw new MailerError({
      code: "RELAY_REJECTED",
      message: error.message,
      details: { ...error.details, emailId: row.id },
    });
  }

  return deps.db.emails.insert({
    email: { ...log, status: "sent", messageId: receipt.messageId, error: null },
  });
}

/** What the subject of a test send starts with, so nobody takes it for the real thing. */
export const TEST_SUBJECT_PREFIX = "[TEST] ";

/** A template as the editor holds it, saved or not. */
export interface TemplateDraft {
  source: string;
  subject: string;
  variables: TemplateVariable[];
  fromAddress?: string | null;
}

/**
 * Sends a template as it is in the editor to one address, saved or not. The
 * draft is checked and rendered the way the preview is, and goes out with a
 * subject that starts with `[TEST] `.
 */
export async function sendTest({
  deps,
  draft,
  values,
  to,
  sender,
  templateSlug,
}: {
  deps: SendDeps;
  draft: TemplateDraft;
  /** Defaults to the variables' samples. */
  values?: VariableValues;
  to: string;
  sender: Sender;
  /** The stored template the draft belongs to, for the log. */
  templateSlug?: string | null;
}): Promise<Email> {
  const rendered = await previewTemplate({
    renderer: deps.renderer,
    source: draft.source,
    subject: draft.subject,
    variables: draft.variables,
    ...(values === undefined ? {} : { values }),
  });

  const subject = rendered.subject.trim();
  if (subject.length === 0) {
    throw invalidContent({ message: "the subject must not be empty", field: "subject" });
  }

  const message: SendMessage = {
    to,
    // A subject at the limit loses its end to the prefix rather than the send.
    subject: `${TEST_SUBJECT_PREFIX}${subject}`.slice(0, MAX_SUBJECT_LENGTH),
    html: rendered.html,
  };
  if (rendered.text.trim() !== "") message.text = rendered.text;
  if (draft.fromAddress) message.from = draft.fromAddress;

  return send({ deps, message, sender, testOf: templateSlug ?? null });
}
