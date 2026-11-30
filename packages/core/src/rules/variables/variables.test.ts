import { describe, expect, test } from "bun:test";
import { MailerError, type TemplateVariable } from "../../types";
import {
  checkSubject,
  checkValues,
  interpolate,
  placeholders,
  sampleValues,
  validateDeclarations,
} from "./variables.ts";

type Overrides = Partial<TemplateVariable> & Pick<TemplateVariable, "name">;

function variable(overrides: Overrides): TemplateVariable {
  return { type: "string", required: true, sample: "sample", ...overrides };
}

function refusal(run: () => unknown): MailerError {
  try {
    run();
  } catch (error) {
    if (error instanceof MailerError) return error;
    throw error;
  }
  throw new Error("expected the call to be refused");
}

describe("a value fits its type", () => {
  test("a string fits a string variable", () => {
    const variables = [variable({ name: "name" })];
    expect(checkValues({ variables, values: { name: "Ada" } })).toEqual({ name: "Ada" });
  });

  test("a number is refused for a string variable", () => {
    const variables = [variable({ name: "name" })];
    const error = refusal(() => checkValues({ variables, values: { name: 3 } }));
    expect(error.code).toBe("INVALID_VARIABLE");
    expect(error.details).toEqual({ variable: "name", expected: "string" });
  });

  test("NaN and Infinity are refused for a number variable", () => {
    const variables = [variable({ name: "count", type: "number", sample: 1 })];
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const error = refusal(() => checkValues({ variables, values: { count: value } }));
      expect(error.code).toBe("INVALID_VARIABLE");
      expect(error.details).toEqual({ variable: "count", expected: "number" });
    }
  });

  test("the string true is refused for a boolean variable", () => {
    const variables = [variable({ name: "active", type: "boolean", sample: true })];
    const error = refusal(() => checkValues({ variables, values: { active: "true" } }));
    expect(error.code).toBe("INVALID_VARIABLE");
    expect(error.details).toEqual({ variable: "active", expected: "boolean" });
  });

  test("a nested object and an array fit json", () => {
    const variables = [variable({ name: "meta", type: "json", sample: {} })];
    const nested = { user: { tags: ["a", 1, true, null] } };
    expect(checkValues({ variables, values: { meta: nested } })).toEqual({ meta: nested });
    expect(checkValues({ variables, values: { meta: [1, "two", false] } })).toEqual({
      meta: [1, "two", false],
    });
  });

  test("a function is refused for json", () => {
    const variables = [variable({ name: "meta", type: "json", sample: null })];
    const error = refusal(() => checkValues({ variables, values: { meta: () => 1 } }));
    expect(error.code).toBe("INVALID_VARIABLE");
    expect(error.details).toEqual({ variable: "meta", expected: "json" });
  });

  test("a Date is refused for json", () => {
    const variables = [variable({ name: "meta", type: "json", sample: null })];
    const error = refusal(() => checkValues({ variables, values: { meta: new Date(0) } }));
    expect(error.code).toBe("INVALID_VARIABLE");
    expect(error.details).toEqual({ variable: "meta", expected: "json" });
  });

  test("undefined nested in an object is refused for json", () => {
    const variables = [variable({ name: "meta", type: "json", sample: null })];
    const error = refusal(() => checkValues({ variables, values: { meta: { note: undefined } } }));
    expect(error.code).toBe("INVALID_VARIABLE");
    expect(error.details).toEqual({ variable: "meta", expected: "json" });
  });

  test("a bigint is refused for json", () => {
    const variables = [variable({ name: "meta", type: "json", sample: null })];
    const error = refusal(() => checkValues({ variables, values: { meta: 1n } }));
    expect(error.code).toBe("INVALID_VARIABLE");
    expect(error.details).toEqual({ variable: "meta", expected: "json" });
  });
});

describe("validateDeclarations", () => {
  test("a good list passes", () => {
    const variables = [
      variable({ name: "name", type: "string", sample: "Ada" }),
      variable({ name: "count", type: "number", required: false, sample: undefined }),
      variable({ name: "meta", type: "json", required: false, sample: null }),
    ];
    expect(() => validateDeclarations(variables)).not.toThrow();
  });

  test("a bad name is refused", () => {
    const error = refusal(() => validateDeclarations([variable({ name: "1x" })]));
    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details).toEqual({ variable: "1x" });
  });

  test("a duplicate name is refused", () => {
    const variables = [variable({ name: "name" }), variable({ name: "name" })];
    const error = refusal(() => validateDeclarations(variables));
    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details).toEqual({ variable: "name" });
  });

  test("an unknown type is refused", () => {
    const broken = { ...variable({ name: "when" }), type: "date" as unknown as TemplateVariable["type"] };
    const error = refusal(() => validateDeclarations([broken]));
    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details).toEqual({ variable: "when" });
  });

  test("a non-boolean required is refused", () => {
    const broken = { ...variable({ name: "name" }), required: "yes" as unknown as boolean };
    const error = refusal(() => validateDeclarations([broken]));
    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details).toEqual({ variable: "name" });
  });

  test("a required variable with no sample is refused", () => {
    for (const sample of [undefined, null]) {
      const error = refusal(() => validateDeclarations([variable({ name: "name", sample })]));
      expect(error.code).toBe("INVALID_TEMPLATE");
      expect(error.details).toEqual({ variable: "name" });
    }
  });

  test("a sample of the wrong type is refused", () => {
    const variables = [variable({ name: "count", type: "number", sample: "three" })];
    const error = refusal(() => validateDeclarations(variables));
    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details).toEqual({ variable: "count" });
  });

  test("an optional variable with no sample passes", () => {
    const variables = [variable({ name: "note", required: false, sample: undefined })];
    expect(() => validateDeclarations(variables)).not.toThrow();
  });
});

describe("checkValues", () => {
  test("a full valid set is returned", () => {
    const variables = [
      variable({ name: "name", type: "string" }),
      variable({ name: "count", type: "number", sample: 1 }),
      variable({ name: "active", type: "boolean", sample: true }),
      variable({ name: "items", type: "json", sample: [] }),
    ];
    const values = { name: "Ada", count: 3, active: true, items: [1, "two"] };
    expect(checkValues({ variables, values })).toEqual(values);
  });

  test("a missing required variable is refused and named", () => {
    const variables = [variable({ name: "name" }), variable({ name: "note", required: false })];
    const error = refusal(() => checkValues({ variables, values: {} }));
    expect(error.code).toBe("MISSING_VARIABLE");
    expect(error.details).toEqual({ variable: "name" });
  });

  test("null for a required variable counts as missing", () => {
    const text = [variable({ name: "name" })];
    expect(refusal(() => checkValues({ variables: text, values: { name: null } })).code).toBe(
      "MISSING_VARIABLE",
    );

    const json = [variable({ name: "meta", type: "json", sample: null })];
    expect(refusal(() => checkValues({ variables: json, values: { meta: null } })).code).toBe(
      "MISSING_VARIABLE",
    );
  });

  test("an unknown key is refused and named", () => {
    const variables = [variable({ name: "name" })];
    const error = refusal(() => checkValues({ variables, values: { name: "Ada", extra: true } }));
    expect(error.code).toBe("UNKNOWN_VARIABLE");
    expect(error.details).toEqual({ variable: "extra" });
  });

  test("a wrong type is refused with the variable and the expected type", () => {
    const variables = [variable({ name: "count", type: "number", sample: 1 })];
    const error = refusal(() => checkValues({ variables, values: { count: "three" } }));
    expect(error.code).toBe("INVALID_VARIABLE");
    expect(error.details).toEqual({ variable: "count", expected: "number" });
  });

  test("an optional variable left out is absent from the result", () => {
    const variables = [variable({ name: "name" }), variable({ name: "note", required: false })];
    const checked = checkValues({ variables, values: { name: "Ada" } });
    expect(Object.keys(checked)).toEqual(["name"]);
    expect(checked).toEqual({ name: "Ada" });
  });

  test("an unknown key wins over a missing one", () => {
    const variables = [variable({ name: "name" })];
    const error = refusal(() => checkValues({ variables, values: { extra: true } }));
    expect(error.code).toBe("UNKNOWN_VARIABLE");
    expect(error.details).toEqual({ variable: "extra" });
  });

  test("the input object is unchanged", () => {
    const variables = [variable({ name: "name" })];
    const values = { name: "Ada" };
    const snapshot = { ...values };
    const checked = checkValues({ variables, values });
    expect(values).toEqual(snapshot);
    expect(checked).not.toBe(values);
  });
});

describe("sampleValues", () => {
  test("returns the samples and skips variables without one", () => {
    const variables = [
      variable({ name: "name", sample: "Ada" }),
      variable({ name: "count", type: "number", sample: 3 }),
      variable({ name: "note", required: false, sample: undefined }),
    ];
    const samples = sampleValues(variables);
    expect(samples).toEqual({ name: "Ada", count: 3 });
    expect(Object.keys(samples)).toEqual(["name", "count"]);
  });
});

describe("placeholders", () => {
  test("none", () => {
    expect(placeholders("Hello there")).toEqual([]);
  });

  test("one", () => {
    expect(placeholders("Hello {{name}}")).toEqual(["name"]);
  });

  test("the same one twice appears once", () => {
    expect(placeholders("{{name}} and {{name}}")).toEqual(["name"]);
  });

  test("two appear in order", () => {
    expect(placeholders("{{first}} then {{second}}")).toEqual(["first", "second"]);
  });

  test("inner whitespace is allowed", () => {
    expect(placeholders("Hi {{  name\t}}")).toEqual(["name"]);
  });

  test("invalid braces are not placeholders", () => {
    expect(placeholders("{{ 1x }} and {{a.b}} and {{}}")).toEqual([]);
  });
});

describe("checkSubject", () => {
  test("passes when every placeholder is declared", () => {
    const variables = [variable({ name: "name" }), variable({ name: "count", type: "number", sample: 1 })];
    expect(() => checkSubject({ subject: "Hi {{name}}, {{ count }} items", variables })).not.toThrow();
  });

  test("refuses the first undeclared placeholder and names it", () => {
    const variables = [variable({ name: "known" })];
    const error = refusal(() =>
      checkSubject({ subject: "{{known}} {{unknown}} {{alsoUnknown}}", variables }),
    );
    expect(error.code).toBe("UNDECLARED_PLACEHOLDER");
    expect(error.details).toEqual({ variable: "unknown" });
  });
});

describe("interpolate", () => {
  test("fills a string, a number, a boolean and an array", () => {
    const subject = "{{greeting}}, {{count}} {{active}} {{items}}";
    const values = { greeting: "Hi", count: 3, active: true, items: [1, "two"] };
    expect(interpolate({ subject, values })).toBe('Hi, 3 true [1,"two"]');
  });

  test("a missing value becomes empty", () => {
    for (const values of [{}, { missing: undefined }, { missing: null }]) {
      expect(interpolate({ subject: "before {{missing}} after", values })).toBe("before  after");
    }
  });

  test("non-placeholder braces are untouched", () => {
    expect(interpolate({ subject: "{{ 1x }} {{a.b}} {plain}", values: {} })).toBe(
      "{{ 1x }} {{a.b}} {plain}",
    );
  });

  test("an inserted placeholder is not expanded", () => {
    const values = { outer: "{{inner}}", inner: "boom" };
    expect(interpolate({ subject: "{{outer}}", values })).toBe("{{inner}}");
  });
});
