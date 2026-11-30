import { describe, expect, test } from "bun:test";
import type { TemplateSummary } from "../api.ts";
import { filterTemplates, variableCount } from "./list.ts";

function template(fields: Partial<TemplateSummary> & { id: string }): TemplateSummary {
  return {
    slug: "welcome",
    name: "Welcome",
    subject: "Hello there",
    fromAddress: null,
    variables: [],
    createdBy: "ada@example.com",
    updatedBy: "ada@example.com",
    createdAt: 1_800_000_000,
    updatedAt: 1_800_000_000,
    ...fields,
  };
}

function ids(templates: TemplateSummary[]): string[] {
  return templates.map((entry) => entry.id);
}

describe("filterTemplates", () => {
  test("an empty query returns all the templates", () => {
    const templates = [template({ id: "a" }), template({ id: "b" })];
    expect(ids(filterTemplates({ templates, query: "" }))).toEqual(["a", "b"]);
  });

  test("a whitespace-only query returns all the templates", () => {
    const templates = [template({ id: "a" }), template({ id: "b" })];
    expect(ids(filterTemplates({ templates, query: "   " }))).toEqual(["a", "b"]);
  });

  test("matches the name", () => {
    const templates = [
      template({ id: "a", name: "Welcome" }),
      template({ id: "b", name: "Password reset", slug: "password-reset" }),
    ];
    expect(ids(filterTemplates({ templates, query: "welcome" }))).toEqual(["a"]);
  });

  test("matches the slug", () => {
    const templates = [
      template({ id: "a", slug: "welcome" }),
      template({ id: "b", slug: "password-reset" }),
    ];
    expect(ids(filterTemplates({ templates, query: "password" }))).toEqual(["b"]);
  });

  test("matches the subject", () => {
    const templates = [
      template({ id: "a", subject: "Your first invoice" }),
      template({ id: "b", subject: "A note from us" }),
    ];
    expect(ids(filterTemplates({ templates, query: "invoice" }))).toEqual(["a"]);
  });

  test("ignores letter case", () => {
    const templates = [template({ id: "a", name: "Welcome" })];
    expect(ids(filterTemplates({ templates, query: "WeLcOmE" }))).toEqual(["a"]);
  });

  test("ignores spaces around the query", () => {
    const templates = [template({ id: "a", name: "Welcome" })];
    expect(ids(filterTemplates({ templates, query: "  welcome  " }))).toEqual(["a"]);
  });

  test("requires every word, which may match different fields", () => {
    const templates = [
      template({ id: "a", name: "Welcome", slug: "welcome", subject: "Your invoice" }),
      template({ id: "b", name: "Welcome", slug: "welcome", subject: "Password reset" }),
    ];
    expect(ids(filterTemplates({ templates, query: "welcome invoice" }))).toEqual(["a"]);
  });

  test("returns an empty list when nothing matches", () => {
    const templates = [template({ id: "a", name: "Welcome", slug: "welcome", subject: "Hello" })];
    expect(filterTemplates({ templates, query: "missing" })).toEqual([]);
  });

  test("keeps the order of the input", () => {
    const templates = [
      template({ id: "c", subject: "A note" }),
      template({ id: "a", subject: "Another note" }),
      template({ id: "b", subject: "The last note" }),
    ];
    expect(ids(filterTemplates({ templates, query: "note" }))).toEqual(["c", "a", "b"]);
  });

  test("does not mutate the input", () => {
    const templates = [
      template({ id: "b", name: "Beta" }),
      template({ id: "a", name: "Alpha" }),
    ];
    const before = templates.map((entry) => entry.id);
    filterTemplates({ templates, query: "a" });
    expect(templates.map((entry) => entry.id)).toEqual(before);
  });
});

describe("variableCount", () => {
  test("zero variables", () => {
    expect(variableCount(0)).toBe("No variables");
  });

  test("one variable", () => {
    expect(variableCount(1)).toBe("1 variable");
  });

  test("two variables", () => {
    expect(variableCount(2)).toBe("2 variables");
  });
});
