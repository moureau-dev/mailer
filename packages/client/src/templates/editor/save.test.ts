import { describe, expect, test } from "bun:test";
import { problemsByField, refusedField } from "./save.ts";

describe("problemsByField", () => {
  test("keys each message by its field", () => {
    expect(
      problemsByField([
        { field: "name", message: "Enter a name." },
        { field: "variables.v1.sample", message: "Enter a number." },
      ]),
    ).toEqual({ name: "Enter a name.", "variables.v1.sample": "Enter a number." });
  });

  test("keeps the first message of a field", () => {
    expect(
      problemsByField([
        { field: "slug", message: "first" },
        { field: "slug", message: "second" },
      ]),
    ).toEqual({ slug: "first" });
  });

  test("no problems is an empty record", () => {
    expect(problemsByField([])).toEqual({});
  });
});

describe("refusedField", () => {
  const field = (code: Parameters<typeof refusedField>[0]["code"], details: Record<string, unknown> = {}) =>
    refusedField({ code, details });

  test("a taken slug belongs to the slug", () => {
    expect(field("SLUG_TAKEN", { slug: "welcome" })).toBe("slug");
  });

  test("a bad From address, or one outside the allowed domains, belongs to From", () => {
    expect(field("INVALID_ADDRESS")).toBe("fromAddress");
    expect(field("INVALID_FROM_DOMAIN", { domain: "other.com" })).toBe("fromAddress");
  });

  test("an undeclared placeholder belongs to the subject", () => {
    expect(field("UNDECLARED_PLACEHOLDER", { variable: "nmae" })).toBe("subject");
  });

  test("a template that does not render belongs to the source", () => {
    expect(field("RENDER_FAILED")).toBe("source");
    expect(field("RENDER_TIMEOUT")).toBe("source");
  });

  test("an invalid template names its own field", () => {
    expect(field("INVALID_TEMPLATE", { field: "name" })).toBe("name");
    expect(field("INVALID_TEMPLATE", { variable: "count" })).toBeNull();
  });

  test("anything else is about the request as a whole", () => {
    expect(field("UNKNOWN")).toBeNull();
    expect(field("INTERNAL")).toBeNull();
    expect(field("UNAUTHORIZED")).toBeNull();
  });
});
