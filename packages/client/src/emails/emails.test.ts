import { describe, expect, test } from "bun:test";
import {
  hasFilters,
  NO_FILTERS,
  pageCount,
  queryKey,
  rangeLabel,
  recipientSummary,
  senderLabel,
  toQuery,
} from "./emails.ts";

describe("toQuery", () => {
  test("no filters gives only the page and the page size", () => {
    expect(toQuery(NO_FILTERS)).toEqual({ page: 1, pageSize: 25 });
  });

  test("the page alone", () => {
    expect(toQuery({ page: 3, status: "", template: "" })).toEqual({ page: 3, pageSize: 25 });
  });

  test("the status alone", () => {
    expect(toQuery({ page: 1, status: "failed", template: "" })).toEqual({
      page: 1,
      pageSize: 25,
      status: "failed",
    });
  });

  test("the template alone", () => {
    expect(toQuery({ page: 1, status: "", template: "welcome" })).toEqual({
      page: 1,
      pageSize: 25,
      template: "welcome",
    });
  });

  test("both filters", () => {
    expect(toQuery({ page: 2, status: "sent", template: "welcome" })).toEqual({
      page: 2,
      pageSize: 25,
      status: "sent",
      template: "welcome",
    });
  });

  test("an empty filter is never sent", () => {
    const query = toQuery({ page: 1, status: "", template: "" });
    expect("status" in query).toBe(false);
    expect("template" in query).toBe(false);
  });
});

describe("queryKey", () => {
  test("equal filters give the same key", () => {
    expect(queryKey({ page: 2, status: "sent", template: "welcome" })).toBe(
      queryKey({ page: 2, status: "sent", template: "welcome" }),
    );
  });

  test("a different page gives a different key", () => {
    expect(queryKey({ page: 1, status: "", template: "" })).not.toBe(
      queryKey({ page: 2, status: "", template: "" }),
    );
  });

  test("a different status gives a different key", () => {
    expect(queryKey({ page: 1, status: "sent", template: "" })).not.toBe(
      queryKey({ page: 1, status: "failed", template: "" }),
    );
  });

  test("a different template gives a different key", () => {
    expect(queryKey({ page: 1, status: "", template: "welcome" })).not.toBe(
      queryKey({ page: 1, status: "", template: "receipt" }),
    );
  });
});

describe("hasFilters", () => {
  test("the page alone is not a filter", () => {
    expect(hasFilters({ page: 4, status: "", template: "" })).toBe(false);
  });

  test("a status is a filter", () => {
    expect(hasFilters({ page: 1, status: "failed", template: "" })).toBe(true);
  });

  test("a template is a filter", () => {
    expect(hasFilters({ page: 1, status: "", template: "welcome" })).toBe(true);
  });
});

describe("pageCount", () => {
  test("a total of 0 makes 1 page", () => {
    expect(pageCount({ total: 0, pageSize: 25 })).toBe(1);
  });

  test("a total of 25 makes 1 page", () => {
    expect(pageCount({ total: 25, pageSize: 25 })).toBe(1);
  });

  test("a total of 26 makes 2 pages", () => {
    expect(pageCount({ total: 26, pageSize: 25 })).toBe(2);
  });

  test("a total of 50 makes 2 pages", () => {
    expect(pageCount({ total: 50, pageSize: 25 })).toBe(2);
  });

  test("a total of 51 makes 3 pages", () => {
    expect(pageCount({ total: 51, pageSize: 25 })).toBe(3);
  });
});

describe("rangeLabel", () => {
  test("the first page of 120", () => {
    expect(rangeLabel({ page: 1, pageSize: 25, total: 120 })).toBe("Showing 1-25 of 120");
  });

  test("the last, partial page", () => {
    expect(rangeLabel({ page: 5, pageSize: 25, total: 120 })).toBe("Showing 101-120 of 120");
  });

  test("exactly one full page", () => {
    expect(rangeLabel({ page: 1, pageSize: 25, total: 25 })).toBe("Showing 1-25 of 25");
  });

  test("a total of 0", () => {
    expect(rangeLabel({ page: 1, pageSize: 25, total: 0 })).toBe("No emails");
  });

  test("a page past the end", () => {
    expect(rangeLabel({ page: 6, pageSize: 25, total: 120 })).toBe("Showing 0 of 120");
  });
});

describe("recipientSummary", () => {
  test("one recipient", () => {
    expect(
      recipientSummary({ recipients: { to: ["ana@example.com"], cc: [], bcc: [] } }),
    ).toBe("ana@example.com");
  });

  test("one to, one cc and one bcc", () => {
    expect(
      recipientSummary({
        recipients: { to: ["ana@example.com"], cc: ["bo@example.com"], bcc: ["cy@example.com"] },
      }),
    ).toBe("ana@example.com and 2 more");
  });

  test("two to", () => {
    expect(
      recipientSummary({ recipients: { to: ["ana@example.com", "bo@example.com"], cc: [], bcc: [] } }),
    ).toBe("ana@example.com and 1 more");
  });
});

describe("senderLabel", () => {
  test("a key that still exists", () => {
    expect(senderLabel({ apiKeyId: "key-1", apiKeyName: "Production", sentBy: null })).toBe("Production");
  });

  test("a deleted key", () => {
    expect(senderLabel({ apiKeyId: null, apiKeyName: "Production", sentBy: null })).toBe(
      "A deleted key (Production)",
    );
  });

  test("a test a person sent as a key names both", () => {
    expect(senderLabel({ apiKeyId: "key-1", apiKeyName: "Production", sentBy: "ana@example.com" })).toBe(
      "Production, test by ana@example.com",
    );
    expect(senderLabel({ apiKeyId: null, apiKeyName: "Production", sentBy: "ana@example.com" })).toBe(
      "A deleted key (Production), test by ana@example.com",
    );
  });

  test("the command line", () => {
    expect(senderLabel({ apiKeyId: null, apiKeyName: null, sentBy: "cli" })).toBe("Command line");
  });

  test("a test send", () => {
    expect(senderLabel({ apiKeyId: null, apiKeyName: null, sentBy: "ana@example.com" })).toBe(
      "Test send by ana@example.com",
    );
  });

  test("nothing known", () => {
    expect(senderLabel({ apiKeyId: null, apiKeyName: null, sentBy: null })).toBe("Unknown");
  });
});
