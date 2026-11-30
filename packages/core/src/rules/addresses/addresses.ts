import { MAX_RECIPIENTS, MailerError, type Recipients } from "../../types";

/** An address with the display name it was written with, if any. */
export interface ParsedAddress {
  /** The bare address, lowercased. */
  address: string;
  name: string | null;
}

const LINE_BREAK = /[\r\n]/;
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;
const INVALID_ADDRESS_CHARACTERS = /[<>(),;:"]/;
const DOMAIN_CHARACTERS = /^[A-Za-z0-9.-]+$/;
const UNQUOTED_NAME = /^[\p{L}\p{N} .\-_']+$/u;

function refuseAddress(value: string): never {
  throw new MailerError({
    code: "INVALID_ADDRESS",
    message: "Invalid email address",
    details: { value },
  });
}

function checkAddress({ value, raw }: { value: string; raw: string }): string {
  if (/\s/.test(value) || INVALID_ADDRESS_CHARACTERS.test(value)) refuseAddress(raw);

  const parts = value.split("@");
  if (parts.length !== 2) refuseAddress(raw);

  const local = parts[0] ?? "";
  const domain = parts[1] ?? "";
  if (local === "" || domain === "") refuseAddress(raw);

  if (!domain.includes(".")) refuseAddress(raw);
  if (domain.startsWith(".") || domain.endsWith(".")) refuseAddress(raw);
  if (domain.startsWith("-") || domain.endsWith("-")) refuseAddress(raw);
  if (domain.includes("..")) refuseAddress(raw);
  if (!DOMAIN_CHARACTERS.test(domain)) refuseAddress(raw);

  return value.toLowerCase();
}

function readName(display: string): string | null {
  let name = display;
  if (name.length >= 2 && name.startsWith('"') && name.endsWith('"')) {
    name = name.slice(1, -1).replace(/\\([\\"])/g, "$1");
  }
  name = name.trim();
  return name === "" ? null : name;
}

/** Parses `a@b.co`, `Name <a@b.co>` or `"Name" <a@b.co>`. */
export function parseAddress(value: string): ParsedAddress {
  if (CONTROL_CHARACTER.test(value)) refuseAddress(value);
  if (LINE_BREAK.test(value) || value.trim() === "") refuseAddress(value);

  const text = value.trim();
  const open = text.indexOf("<");
  const close = text.indexOf(">");

  if (open === -1 && close === -1) {
    return { address: checkAddress({ value: text, raw: value }), name: null };
  }

  if (open === -1 || close === -1 || close < open) refuseAddress(value);
  if (text.slice(close + 1).trim() !== "") refuseAddress(value);

  const address = text.slice(open + 1, close).trim();
  return { address: checkAddress({ value: address, raw: value }), name: readName(text.slice(0, open).trim()) };
}

/** Writes an address back as a header value: `a@b.co` or `Name <a@b.co>`. */
export function formatAddress(parsed: ParsedAddress): string {
  const { address, name } = parsed;
  if (name === null) return address;
  if (UNQUOTED_NAME.test(name)) return `${name} <${address}>`;
  const escaped = name.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `"${escaped}" <${address}>`;
}

/** The part of a bare address after the `@`, lowercased. */
export function domainOf(address: string): string {
  const at = address.lastIndexOf("@");
  return (at === -1 ? address : address.slice(at + 1)).toLowerCase();
}

/** Parses a From address and refuses one whose domain is not allowed. */
export function assertFromAllowed({ from, domains }: { from: string; domains: string[] }): ParsedAddress {
  const parsed = parseAddress(from);
  const domain = domainOf(parsed.address);
  const allowed = domains.some((candidate) => candidate.toLowerCase() === domain);
  if (!allowed) {
    throw new MailerError({
      code: "INVALID_FROM_DOMAIN",
      message: "The From address must use an allowed domain",
      details: { domain },
    });
  }
  return parsed;
}

/** The recipients of a send as bare, lowercased, deduplicated lists. */
export function normalizeRecipients({
  to,
  cc,
  bcc,
}: {
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
}): Recipients {
  const seen = new Set<string>();

  function take(input: string | string[] | undefined): string[] {
    if (input === undefined) return [];
    const entries = Array.isArray(input) ? input : [input];
    const kept: string[] = [];
    for (const entry of entries) {
      const { address } = parseAddress(entry);
      if (seen.has(address)) continue;
      seen.add(address);
      kept.push(address);
    }
    return kept;
  }

  const recipients: Recipients = { to: take(to), cc: take(cc), bcc: take(bcc) };

  if (recipients.to.length === 0) {
    throw new MailerError({
      code: "INVALID_ADDRESS",
      message: "At least one recipient is required",
      details: { value: "" },
    });
  }

  const count = recipients.to.length + recipients.cc.length + recipients.bcc.length;
  if (count > MAX_RECIPIENTS) {
    throw new MailerError({
      code: "TOO_MANY_RECIPIENTS",
      message: `A send may have at most ${MAX_RECIPIENTS} recipients`,
      details: { count, max: MAX_RECIPIENTS },
    });
  }

  return recipients;
}

/** Refuses a header value that could start a new header line. */
export function assertHeaderSafe({ name, value }: { name: string; value: string }): void {
  if (LINE_BREAK.test(value)) {
    throw new MailerError({
      code: "INVALID_CONTENT",
      message: `${name} must not contain a line break`,
      details: { field: name },
    });
  }
}
