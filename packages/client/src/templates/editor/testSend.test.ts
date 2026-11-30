import { describe, expect, test } from "bun:test";
import type { TemplateVariable } from "../../api.ts";
import {
  fieldHint,
  NO_KEY,
  refusedVariable,
  senderOptions,
  testBody,
  testFields,
  testValues,
  withText,
  type TestField,
} from "./testSend.ts";

const VARIABLES: TemplateVariable[] = [
  { name: "name", type: "string", required: true, sample: "Ada" },
  { name: "count", type: "number", required: true, sample: 3 },
  { name: "vip", type: "boolean", required: false, sample: true },
  { name: "order", type: "json", required: false, sample: { id: 7, items: ["a"] } },
  { name: "note", type: "string", required: false, sample: undefined },
];

function field(overrides: Partial<TestField>): TestField {
  return { name: "x", type: "string", required: true, text: "", ...overrides };
}

describe("testFields", () => {
  test("starts each variable from its sample, as text", () => {
    expect(testFields(VARIABLES)).toEqual([
      { name: "name", type: "string", required: true, text: "Ada" },
      { name: "count", type: "number", required: true, text: "3" },
      { name: "vip", type: "boolean", required: false, text: "true" },
      { name: "order", type: "json", required: false, text: '{\n  "id": 7,\n  "items": [\n    "a"\n  ]\n}' },
      { name: "note", type: "string", required: false, text: "" },
    ]);
  });

  test("a template with no variables has no fields", () => {
    expect(testFields([])).toEqual([]);
  });
});

describe("withText", () => {
  test("changes the one field and leaves the others", () => {
    const fields = testFields(VARIABLES);
    const changed = withText({ fields, name: "count", text: "12" });
    expect(changed[1]?.text).toBe("12");
    expect(changed[0]).toEqual(fields[0]);
    expect(fields[1]?.text).toBe("3");
  });
});

describe("testValues", () => {
  test("the untouched fields give back the samples, with their types", () => {
    expect(testValues(testFields(VARIABLES))).toEqual({
      ok: true,
      values: { name: "Ada", count: 3, vip: true, order: { id: 7, items: ["a"] } },
    });
  });

  test("an optional variable left empty is not sent", () => {
    const result = testValues([
      field({ name: "note", required: false, text: "  " }),
      field({ name: "count", type: "number", required: false, text: "" }),
      field({ name: "vip", type: "boolean", required: false, text: "" }),
      field({ name: "order", type: "json", required: false, text: "" }),
    ]);
    expect(result).toEqual({ ok: true, values: {} });
  });

  test("a required text may be empty, and is sent as it is typed", () => {
    expect(testValues([field({ name: "name", text: "" })])).toEqual({ ok: true, values: { name: "" } });
    expect(testValues([field({ name: "name", text: " Ada " })])).toEqual({ ok: true, values: { name: " Ada " } });
  });

  test("any other required variable left empty is a problem", () => {
    const result = testValues([
      field({ name: "count", type: "number", text: "" }),
      field({ name: "vip", type: "boolean", text: "" }),
      field({ name: "order", type: "json", text: " " }),
    ]);
    expect(result).toEqual({
      ok: false,
      problems: {
        count: "A required variable needs a value.",
        vip: "A required variable needs a value.",
        order: "A required variable needs a value.",
      },
    });
  });

  test("text that does not fit the type is a problem on that field only", () => {
    const result = testValues([
      field({ name: "name", text: "Ada" }),
      field({ name: "count", type: "number", text: "three" }),
      field({ name: "vip", type: "boolean", text: "yes" }),
      field({ name: "order", type: "json", text: "{ id: 7 }" }),
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.problems).sort()).toEqual(["count", "order", "vip"]);
    expect(result.problems.count).toBe("Enter a number.");
    expect(result.problems.vip).toBe("Enter true or false.");
  });

  test("numbers, booleans and JSON come out as values, not text", () => {
    const result = testValues([
      field({ name: "count", type: "number", text: " 4.5 " }),
      field({ name: "vip", type: "boolean", text: "false" }),
      field({ name: "order", type: "json", text: "[1, null]" }),
      field({ name: "nothing", type: "json", text: "null" }),
    ]);
    expect(result).toEqual({ ok: true, values: { count: 4.5, vip: false, order: [1, null], nothing: null } });
  });
});

describe("fieldHint", () => {
  test("names the type and whether the variable may be left out", () => {
    expect(fieldHint({ type: "string", required: true })).toBe("Text, required");
    expect(fieldHint({ type: "number", required: false })).toBe("Number, optional");
    expect(fieldHint({ type: "boolean", required: true })).toBe("True or false, required");
    expect(fieldHint({ type: "json", required: false })).toBe("JSON, optional");
  });
});

describe("senderOptions", () => {
  test("the signed-in person comes first, then the keys by name with their prefix", () => {
    expect(
      senderOptions([
        { id: "k2", name: "web", prefix: "mlr_bbbb" },
        { id: "k1", name: "billing", prefix: "mlr_aaaa" },
      ]),
    ).toEqual([
      { value: NO_KEY, label: "Me, without a key" },
      { value: "k1", label: "billing (mlr_aaaa…)" },
      { value: "k2", label: "web (mlr_bbbb…)" },
    ]);
  });

  test("two keys with one name are told apart by their prefix, and the list given is left as it was", () => {
    const keys = [
      { id: "k2", name: "ci", prefix: "mlr_zzzz" },
      { id: "k1", name: "ci", prefix: "mlr_aaaa" },
    ];
    expect(senderOptions(keys).map((option) => option.value)).toEqual([NO_KEY, "k1", "k2"]);
    expect(keys.map((key) => key.id)).toEqual(["k2", "k1"]);
  });

  test("with no keys there is only the person", () => {
    expect(senderOptions([])).toEqual([{ value: NO_KEY, label: "Me, without a key" }]);
  });
});

describe("testBody", () => {
  const input = {
    slug: "welcome",
    name: "Welcome",
    source: "export default () => null;",
    subject: "Hello {{name}}",
    fromAddress: null,
    variables: [VARIABLES[0]].filter((variable) => variable !== undefined),
  };

  test("carries the template as the editor holds it, and the values, and nothing about where it is stored", () => {
    expect(testBody({ input, values: { name: "Ada" }, apiKeyId: NO_KEY, templateId: null })).toEqual({
      source: "export default () => null;",
      subject: "Hello {{name}}",
      fromAddress: null,
      variables: [{ name: "name", type: "string", required: true, sample: "Ada" }],
      values: { name: "Ada" },
    });
  });

  test("names the key only when one is chosen, and the stored template only when there is one", () => {
    const body = testBody({ input, values: {}, apiKeyId: "k1", templateId: "t1" });
    expect(body.apiKeyId).toBe("k1");
    expect(body.templateId).toBe("t1");

    const plain = testBody({ input, values: {}, apiKeyId: NO_KEY, templateId: null });
    expect("apiKeyId" in plain).toBe(false);
    expect("templateId" in plain).toBe(false);
  });

  test("a From address goes along, and a missing one is null", () => {
    expect(
      testBody({ input: { ...input, fromAddress: "News <news@example.com>" }, values: {}, apiKeyId: NO_KEY, templateId: null })
        .fromAddress,
    ).toBe("News <news@example.com>");
    const { fromAddress: _left, ...without } = input;
    expect(testBody({ input: without, values: {}, apiKeyId: NO_KEY, templateId: null }).fromAddress).toBeNull();
  });
});

describe("refusedVariable", () => {
  test("a refusal about a variable names it", () => {
    for (const code of ["MISSING_VARIABLE", "INVALID_VARIABLE", "UNKNOWN_VARIABLE"] as const) {
      expect(refusedVariable({ code, details: { variable: "count" } })).toBe("count");
    }
  });

  test("a refusal about anything else, or without a name, is about the whole send", () => {
    expect(refusedVariable({ code: "RELAY_REJECTED", details: { variable: "count" } })).toBeNull();
    expect(refusedVariable({ code: "RENDER_FAILED", details: {} })).toBeNull();
    expect(refusedVariable({ code: "INVALID_VARIABLE", details: {} })).toBeNull();
    expect(refusedVariable({ code: "INVALID_VARIABLE", details: { variable: 3 } })).toBeNull();
    expect(refusedVariable({ code: "UNKNOWN", details: { variable: "count" } })).toBeNull();
  });
});
