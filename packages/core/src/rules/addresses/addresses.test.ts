import { describe, expect, test } from "bun:test";
import { MAX_RECIPIENTS, MailerError } from "../../types";
import {
  assertFromAllowed,
  assertHeaderSafe,
  domainOf,
  formatAddress,
  normalizeRecipients,
  parseAddress,
} from "./addresses.ts";

function caught(run: () => unknown): MailerError {
  try {
    run();
  } catch (error) {
    if (error instanceof MailerError) return error;
    throw error;
  }
  throw new Error("expected a MailerError");
}

function addresses(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `user${index}@example.com`);
}

describe("parseAddress", () => {
  test("parses a bare address", () => {
    expect(parseAddress("a@b.co")).toEqual({ address: "a@b.co", name: null });
  });

  test("parses a name before an angle-bracketed address", () => {
    expect(parseAddress("Ana Silva <ana@example.com>")).toEqual({
      address: "ana@example.com",
      name: "Ana Silva",
    });
  });

  test("parses a quoted name", () => {
    expect(parseAddress('"Ana Silva" <ana@example.com>')).toEqual({
      address: "ana@example.com",
      name: "Ana Silva",
    });
  });

  test("lowercases the address and keeps the name as written", () => {
    expect(parseAddress("Ana <ANA@Example.COM>")).toEqual({
      address: "ana@example.com",
      name: "Ana",
    });
  });

  test("trims spaces around the value, the name and the address", () => {
    expect(parseAddress("  Ana < ana@example.com >  ")).toEqual({
      address: "ana@example.com",
      name: "Ana",
    });
  });

  test("gives an empty display name as null", () => {
    expect(parseAddress("<ana@example.com>")).toEqual({ address: "ana@example.com", name: null });
  });

  test("refuses an empty value", () => {
    const error = caught(() => parseAddress(""));
    expect(error.code).toBe("INVALID_ADDRESS");
    expect(error.details).toEqual({ value: "" });
  });

  test("refuses an address without an at sign", () => {
    expect(caught(() => parseAddress("ana.example.com")).code).toBe("INVALID_ADDRESS");
  });

  test("refuses an address with two at signs", () => {
    expect(caught(() => parseAddress("ana@example@example.com")).code).toBe("INVALID_ADDRESS");
  });

  test("refuses a space inside the address", () => {
    expect(caught(() => parseAddress("ana @example.com")).code).toBe("INVALID_ADDRESS");
  });

  test("refuses a control character, in the address or in the name", () => {
    expect(caught(() => parseAddress("ana\u0000@example.com")).code).toBe("INVALID_ADDRESS");
    expect(caught(() => parseAddress("Ana\u0007 <ana@example.com>")).code).toBe("INVALID_ADDRESS");
    expect(caught(() => parseAddress("Ana\tLima <ana@example.com>")).code).toBe("INVALID_ADDRESS");
  });

  test("refuses a line feed", () => {
    expect(caught(() => parseAddress("ana@example.com\n")).code).toBe("INVALID_ADDRESS");
  });

  test("refuses a carriage return inside the display name", () => {
    expect(caught(() => parseAddress("Ana\rSilva <ana@example.com>")).code).toBe("INVALID_ADDRESS");
  });

  test("refuses an unclosed bracket", () => {
    expect(caught(() => parseAddress("Ana <ana@example.com")).code).toBe("INVALID_ADDRESS");
  });

  test("refuses text after the closing bracket", () => {
    expect(caught(() => parseAddress("Ana <ana@example.com> (work)")).code).toBe("INVALID_ADDRESS");
  });

  test("refuses a domain without a dot", () => {
    expect(caught(() => parseAddress("ana@example")).code).toBe("INVALID_ADDRESS");
  });

  test("refuses a domain starting with a dot", () => {
    expect(caught(() => parseAddress("ana@.example.com")).code).toBe("INVALID_ADDRESS");
  });

  test("refuses an empty local part", () => {
    expect(caught(() => parseAddress("@example.com")).code).toBe("INVALID_ADDRESS");
  });
});

describe("formatAddress", () => {
  test("writes a bare address when there is no name", () => {
    expect(formatAddress({ address: "a@b.co", name: null })).toBe("a@b.co");
    expect(parseAddress(formatAddress({ address: "a@b.co", name: null }))).toEqual({
      address: "a@b.co",
      name: null,
    });
  });

  test("writes a plain name without quotes", () => {
    const parsed = { address: "a@b.co", name: "Ana Silva" };
    expect(formatAddress(parsed)).toBe("Ana Silva <a@b.co>");
    expect(parseAddress(formatAddress(parsed))).toEqual({ address: "a@b.co", name: "Ana Silva" });
  });

  test("quotes a name with a comma", () => {
    const parsed = { address: "a@b.co", name: "Silva, Ana" };
    expect(formatAddress(parsed)).toBe('"Silva, Ana" <a@b.co>');
    expect(parseAddress(formatAddress(parsed))).toEqual({ address: "a@b.co", name: "Silva, Ana" });
  });

  test("escapes a double quote in a name", () => {
    const parsed = { address: "a@b.co", name: 'Ana "A" Silva' };
    expect(formatAddress(parsed)).toBe('"Ana \\"A\\" Silva" <a@b.co>');
    expect(parseAddress(formatAddress(parsed))).toEqual({ address: "a@b.co", name: 'Ana "A" Silva' });
  });
});

describe("domainOf", () => {
  test("returns the lowercased domain", () => {
    expect(domainOf("Ana@Example.COM")).toBe("example.com");
  });
});

describe("assertFromAllowed", () => {
  test("returns the parsed address when the domain is allowed", () => {
    expect(assertFromAllowed({ from: "Ana <ana@example.com>", domains: ["example.com"] })).toEqual({
      address: "ana@example.com",
      name: "Ana",
    });
  });

  test("refuses a different domain", () => {
    const error = caught(() =>
      assertFromAllowed({ from: "ana@example.com", domains: ["other.com"] }),
    );
    expect(error.code).toBe("INVALID_FROM_DOMAIN");
    expect(error.details).toEqual({ domain: "example.com" });
  });

  test("refuses a subdomain of an allowed domain", () => {
    expect(caught(() => assertFromAllowed({ from: "ana@mail.example.com", domains: ["example.com"] })).code).toBe(
      "INVALID_FROM_DOMAIN",
    );
  });

  test("ignores case when matching the domain", () => {
    expect(assertFromAllowed({ from: "ana@EXAMPLE.COM", domains: ["Example.COM"] }).address).toBe("ana@example.com");
  });

  test("refuses when no domain is allowed", () => {
    expect(caught(() => assertFromAllowed({ from: "ana@example.com", domains: [] })).code).toBe(
      "INVALID_FROM_DOMAIN",
    );
  });

  test("refuses a malformed From address", () => {
    expect(caught(() => assertFromAllowed({ from: "not-an-address", domains: ["example.com"] })).code).toBe(
      "INVALID_ADDRESS",
    );
  });
});

describe("normalizeRecipients", () => {
  test("takes a single string", () => {
    expect(normalizeRecipients({ to: "ana@example.com" })).toEqual({
      to: ["ana@example.com"],
      cc: [],
      bcc: [],
    });
  });

  test("takes arrays and keeps their order", () => {
    expect(
      normalizeRecipients({
        to: ["a@b.co", "c@d.co"],
        cc: ["e@f.co"],
        bcc: ["g@h.co"],
      }),
    ).toEqual({
      to: ["a@b.co", "c@d.co"],
      cc: ["e@f.co"],
      bcc: ["g@h.co"],
    });
  });

  test("drops display names", () => {
    expect(normalizeRecipients({ to: "Ana <ana@example.com>" }).to).toEqual(["ana@example.com"]);
  });

  test("keeps the same address in to only once", () => {
    expect(normalizeRecipients({ to: ["a@b.co", "A@B.CO"] }).to).toEqual(["a@b.co"]);
  });

  test("keeps an address in to when it also appears in cc", () => {
    const recipients = normalizeRecipients({ to: ["a@b.co"], cc: ["A@b.co"] });
    expect(recipients.to).toEqual(["a@b.co"]);
    expect(recipients.cc).toEqual([]);
  });

  test("keeps an address in cc when it also appears in bcc", () => {
    const recipients = normalizeRecipients({ to: "a@b.co", cc: ["c@d.co"], bcc: ["C@D.CO"] });
    expect(recipients.cc).toEqual(["c@d.co"]);
    expect(recipients.bcc).toEqual([]);
  });

  test("gives empty cc and bcc when they are missing", () => {
    expect(normalizeRecipients({ to: "a@b.co" }).cc).toEqual([]);
    expect(normalizeRecipients({ to: "a@b.co" }).bcc).toEqual([]);
  });

  test("refuses an empty to list", () => {
    expect(caught(() => normalizeRecipients({ to: [] })).code).toBe("INVALID_ADDRESS");
  });

  test("refuses one bad entry", () => {
    expect(caught(() => normalizeRecipients({ to: "a@b.co", cc: ["nope"] })).code).toBe("INVALID_ADDRESS");
  });

  test("accepts exactly the maximum number of distinct addresses", () => {
    const recipients = normalizeRecipients({ to: addresses(MAX_RECIPIENTS) });
    expect(recipients.to.length).toBe(MAX_RECIPIENTS);
  });

  test("refuses one more than the maximum", () => {
    const error = caught(() => normalizeRecipients({ to: addresses(MAX_RECIPIENTS + 1) }));
    expect(error.code).toBe("TOO_MANY_RECIPIENTS");
    expect(error.details).toEqual({ count: MAX_RECIPIENTS + 1, max: MAX_RECIPIENTS });
  });

  test("passes when duplicates bring the count back under the maximum", () => {
    const list = addresses(MAX_RECIPIENTS);
    list.push("USER0@example.com");
    const recipients = normalizeRecipients({ to: list });
    expect(recipients.to.length).toBe(MAX_RECIPIENTS);
  });
});

describe("assertHeaderSafe", () => {
  test("passes a plain value", () => {
    expect(assertHeaderSafe({ name: "Subject", value: "Hello there" })).toBeUndefined();
  });

  test("refuses a line feed", () => {
    const error = caught(() => assertHeaderSafe({ name: "Subject", value: "Hello\nBcc: x@y.co" }));
    expect(error.code).toBe("INVALID_CONTENT");
    expect(error.details).toEqual({ field: "Subject" });
  });

  test("refuses a carriage return", () => {
    expect(caught(() => assertHeaderSafe({ name: "To", value: "a@b.co\r" })).code).toBe("INVALID_CONTENT");
  });
});
