import { describe, expect, test } from "bun:test";
import type { Template, TemplateVariable, VariableType } from "../../api.ts";
import {
  draftFromTemplate,
  draftProblems,
  draftSampleValues,
  draftToInput,
  draftVariables,
  newDraft,
  newVariable,
  parseSample,
  sameDraft,
  sampleText,
  sendSnippet,
  slugify,
  STARTER_SOURCE,
  withName,
  withSlug,
  type Draft,
  type DraftVariable,
} from "./draft.ts";

function withDraft(overrides: Partial<Draft>): Draft {
  return { ...newDraft(), ...overrides };
}

function problemFields(draft: Draft): string[] {
  return draftProblems(draft).map((problem) => problem.field);
}

function variable(overrides: Partial<DraftVariable>): DraftVariable {
  return { key: "k", name: "value", type: "string", required: true, sample: "x", ...overrides };
}

function draftWithVariables(variables: DraftVariable[], subject = "Hi"): Draft {
  return withDraft({ variables, subject });
}

describe("newDraft", () => {
  test("has no problems and sends a required string variable name with the sample Ada", () => {
    expect(draftProblems(newDraft())).toEqual([]);
    const input = draftToInput(newDraft());
    expect(input.variables.find((entry) => entry.name === "name")).toEqual({
      name: "name",
      type: "string",
      required: true,
      sample: "Ada",
    });
  });

  test("starts from the starter source, which is a default exported component using name", () => {
    expect(STARTER_SOURCE).toContain("export default");
    expect(STARTER_SOURCE).toContain("name");
    expect(newDraft().source).toBe(STARTER_SOURCE);
  });
});

describe("slugify", () => {
  test("turns plain words into a slug", () => {
    expect(slugify("Welcome Email")).toBe("welcome-email");
  });

  test("removes accents", () => {
    expect(slugify("Olá São")).toBe("ola-sao");
  });

  test("turns punctuation and runs of spaces into single hyphens", () => {
    expect(slugify("Hello,   World!")).toBe("hello-world");
  });

  test("drops leading and trailing junk", () => {
    expect(slugify("  Hello_World!  ")).toBe("hello-world");
  });

  test("is empty for an input of only symbols", () => {
    expect(slugify("-- !!! --")).toBe("");
  });

  test("cuts a long name to 64 characters", () => {
    const slug = slugify(`${"a".repeat(64)} ${"b".repeat(10)}`);
    expect(slug).toBe("a".repeat(64));
    expect(slug.length).toBe(64);
  });

  test("never leaves a trailing hyphen after cutting", () => {
    const slug = slugify(`${"a".repeat(63)} b`);
    expect(slug).toBe("a".repeat(63));
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("withName and withSlug", () => {
  test("the slug follows the name until the person types a slug, then it stops", () => {
    const named = withName({ draft: newDraft(), name: "Password reset" });
    expect(named.slug).toBe("password-reset");

    const typed = withSlug({ draft: named, slug: "custom-slug" });
    expect(typed.slug).toBe("custom-slug");
    expect(typed.slugTouched).toBe(true);

    const renamed = withName({ draft: typed, name: "Something else" });
    expect(renamed.slug).toBe("custom-slug");
  });

  test("an emptied slug follows the name again", () => {
    const typed = withSlug({ draft: newDraft(), slug: "custom-slug" });
    const emptied = withSlug({ draft: typed, slug: "" });
    expect(emptied.slugTouched).toBe(false);

    const renamed = withName({ draft: emptied, name: "Again" });
    expect(renamed.slug).toBe("again");
  });
});

describe("draftFromTemplate", () => {
  test("round trips a template's fields and variables through draftToInput", () => {
    const variables: TemplateVariable[] = [
      { name: "name", type: "string", required: true, sample: "Ada" },
      { name: "count", type: "number", required: true, sample: 3 },
      { name: "active", type: "boolean", required: true, sample: false },
      { name: "meta", type: "json", required: true, sample: { nested: { list: [1, "two"], ok: true } } },
      { name: "note", type: "string", required: false, sample: undefined },
    ];
    const template: Template = {
      id: "t1",
      slug: "welcome",
      name: "Welcome",
      subject: "Hello {{name}}",
      fromAddress: "team@example.com",
      source: STARTER_SOURCE,
      variables,
      createdBy: "user-1",
      updatedBy: "user-1",
      createdAt: 1,
      updatedAt: 2,
    };

    const draft = draftFromTemplate(template);
    expect(draft.slugTouched).toBe(true);
    expect(draftProblems(draft)).toEqual([]);

    const input = draftToInput(draft);
    expect({
      slug: input.slug,
      name: input.name,
      subject: input.subject,
      fromAddress: input.fromAddress,
      source: input.source,
      variables: input.variables,
    }).toEqual({
      slug: template.slug,
      name: template.name,
      subject: template.subject,
      fromAddress: template.fromAddress,
      source: template.source,
      variables: template.variables,
    });
  });
});

describe("parseSample", () => {
  test("keeps a string as it is", () => {
    expect(parseSample({ type: "string", text: "  Ada  " })).toEqual({ ok: true, value: "  Ada  " });
  });

  test("reads a number and refuses an empty, non numeric or infinite text", () => {
    expect(parseSample({ type: "number", text: " 2.5 " })).toEqual({ ok: true, value: 2.5 });
    expect(parseSample({ type: "number", text: "" }).ok).toBe(false);
    expect(parseSample({ type: "number", text: "abc" }).ok).toBe(false);
    expect(parseSample({ type: "number", text: "Infinity" }).ok).toBe(false);
  });

  test("reads a boolean in any letter case and refuses anything else", () => {
    expect(parseSample({ type: "boolean", text: "true" })).toEqual({ ok: true, value: true });
    expect(parseSample({ type: "boolean", text: " FALSE " })).toEqual({ ok: true, value: false });
    expect(parseSample({ type: "boolean", text: "" }).ok).toBe(false);
    expect(parseSample({ type: "boolean", text: "yes" }).ok).toBe(false);
  });

  test("parses JSON and refuses empty or broken text", () => {
    expect(parseSample({ type: "json", text: '{"a":[1,2]}' })).toEqual({ ok: true, value: { a: [1, 2] } });
    expect(parseSample({ type: "json", text: "null" })).toEqual({ ok: true, value: null });
    expect(parseSample({ type: "json", text: "" }).ok).toBe(false);
    expect(parseSample({ type: "json", text: "{" }).ok).toBe(false);
    expect(parseSample({ type: "json", text: "nope" }).ok).toBe(false);
  });

  test("round trips through sampleText for every kind of value", () => {
    const cases: { type: VariableType; value: unknown }[] = [
      { type: "string", value: "Ada" },
      { type: "number", value: 3 },
      { type: "boolean", value: false },
      { type: "json", value: [1, "two", false] },
      { type: "json", value: { nested: { list: [1, 2] }, label: "x" } },
      { type: "json", value: null },
    ];
    for (const { type, value } of cases) {
      expect(parseSample({ type, text: sampleText({ type, value }) })).toEqual({ ok: true, value });
    }
  });

  test("sampleText is empty for an undefined value and null outside json", () => {
    expect(sampleText({ type: "string", value: undefined })).toBe("");
    expect(sampleText({ type: "json", value: undefined })).toBe("");
    expect(sampleText({ type: "number", value: null })).toBe("");
  });
});

describe("draftProblems", () => {
  test("a clean draft has none", () => {
    expect(problemFields(newDraft())).toEqual([]);
  });

  test("trims names, slugs and subjects before checking", () => {
    const draft = withDraft({ name: " Welcome ", slug: " welcome ", subject: " Hello {{name}} " });
    expect(problemFields(draft)).toEqual([]);
  });

  test("reports an empty name", () => {
    expect(problemFields(withDraft({ name: "  " }))).toContain("name");
  });

  test("reports a name over 120 characters", () => {
    expect(problemFields(withDraft({ name: "a".repeat(121) }))).toContain("name");
  });

  test("reports a slug that does not match the slug pattern", () => {
    expect(problemFields(withDraft({ slug: "Welcome_1" }))).toContain("slug");
  });

  test("reports a slug over 64 characters", () => {
    expect(problemFields(withDraft({ slug: "a".repeat(65) }))).toContain("slug");
  });

  test("reports an empty subject", () => {
    expect(problemFields(withDraft({ subject: "  " }))).toContain("subject");
  });

  test("reports a subject over 255 characters", () => {
    expect(problemFields(withDraft({ subject: "a".repeat(256) }))).toContain("subject");
  });

  test("reports a subject containing a line break", () => {
    expect(problemFields(withDraft({ subject: "Hello\nWorld" }))).toContain("subject");
  });

  test("reports an empty source", () => {
    expect(problemFields(withDraft({ source: "   " }))).toContain("source");
  });

  test("reports more than 50 variables", () => {
    const variables = Array.from({ length: 51 }, (_, index) =>
      variable({ key: `k${index}`, name: `value${index}`, sample: "x" }),
    );
    expect(problemFields(draftWithVariables(variables))).toEqual(["variables"]);
  });

  test("reports an invalid variable name", () => {
    expect(problemFields(draftWithVariables([variable({ name: "1value" })]))).toEqual(["variables.k.name"]);
  });

  test("reports a duplicate name on the second row", () => {
    const variables = [
      variable({ key: "first", name: "value" }),
      variable({ key: "second", name: "value" }),
    ];
    expect(problemFields(draftWithVariables(variables))).toEqual(["variables.second.name"]);
  });

  test("reports a required variable with an empty sample", () => {
    expect(problemFields(draftWithVariables([variable({ sample: "" })]))).toEqual(["variables.k.sample"]);
  });

  test("allows an optional variable with an empty sample", () => {
    expect(problemFields(draftWithVariables([variable({ required: false, sample: "" })]))).toEqual([]);
  });

  test("reports a sample whose text does not parse for its type", () => {
    const draft = draftWithVariables([variable({ type: "number", required: false, sample: "abc" })]);
    expect(problemFields(draft)).toEqual(["variables.k.sample"]);
  });

  test("reports an undeclared placeholder in the subject and names it", () => {
    const problems = draftProblems(withDraft({ subject: "Hello {{who}}" }));
    const onSubject = problems.find((problem) => problem.field === "subject");
    expect(onSubject?.message).toContain("who");
  });

  test("accepts a declared placeholder with spaces", () => {
    expect(problemFields(withDraft({ subject: "Hello {{ name }}" }))).toEqual([]);
  });

  test("reports problems on different fields together", () => {
    const fields = problemFields(withDraft({ name: "", subject: "" }));
    expect(fields).toContain("name");
    expect(fields).toContain("subject");
  });

  test("reports at most one problem per field", () => {
    const fields = problemFields(withDraft({ subject: `${"a".repeat(256)}\n` }));
    expect(fields.filter((field) => field === "subject")).toHaveLength(1);
  });
});

describe("draftVariables", () => {
  test("leaves out the sample of a row that does not parse and keeps the others", () => {
    const draft = draftWithVariables([
      variable({ key: "a", name: "count", type: "number", sample: "3" }),
      variable({ key: "b", name: "broken", type: "number", required: false, sample: "abc" }),
      variable({ key: "c", name: "note", required: false, sample: "hi" }),
    ]);
    expect(draftVariables(draft)).toEqual([
      { name: "count", type: "number", required: true, sample: 3 },
      { name: "broken", type: "number", required: false, sample: undefined },
      { name: "note", type: "string", required: false, sample: "hi" },
    ]);
  });
});

describe("draftSampleValues", () => {
  test("maps names to typed values and skips rows without a usable sample", () => {
    const draft = draftWithVariables([
      variable({ key: "a", name: "count", type: "number", sample: "3" }),
      variable({ key: "b", name: "active", type: "boolean", sample: "false" }),
      variable({ key: "c", name: "meta", type: "json", sample: '{"a":[1,2]}' }),
      variable({ key: "d", name: "broken", type: "number", required: false, sample: "abc" }),
      variable({ key: "e", name: "empty", required: false, sample: "" }),
    ]);
    expect(draftSampleValues(draft)).toEqual({ count: 3, active: false, meta: { a: [1, 2] } });
  });
});

describe("sameDraft", () => {
  test("ignores row keys and slugTouched", () => {
    const base = newDraft();
    const rekeyed = { ...base, slugTouched: true, variables: base.variables.map((row) => ({ ...row, key: "other" })) };
    expect(sameDraft({ a: base, b: rekeyed })).toBe(true);
  });

  test("sees a changed sample, name, type, required flag or source", () => {
    const base = newDraft();
    const change = (patch: Partial<DraftVariable>): Draft => ({
      ...base,
      variables: base.variables.map((row) => ({ ...row, ...patch })),
    });
    expect(sameDraft({ a: base, b: change({ sample: "Grace" }) })).toBe(false);
    expect(sameDraft({ a: base, b: { ...base, name: "Other" } })).toBe(false);
    expect(sameDraft({ a: base, b: change({ type: "number" }) })).toBe(false);
    expect(sameDraft({ a: base, b: change({ required: false }) })).toBe(false);
    expect(sameDraft({ a: base, b: { ...base, source: `${base.source}\n` } })).toBe(false);
  });

  test("sees a changed row order", () => {
    const first = variable({ key: "a", name: "one", sample: "x" });
    const second = variable({ key: "b", name: "two", sample: "y" });
    const a = draftWithVariables([first, second]);
    const b = draftWithVariables([second, first]);
    expect(sameDraft({ a, b })).toBe(false);
  });

  test("treats an empty From and a whitespace From as the same", () => {
    const base = newDraft();
    expect(sameDraft({ a: { ...base, fromAddress: "" }, b: { ...base, fromAddress: "  " } })).toBe(true);
  });

  test("treats surrounding whitespace as the same", () => {
    const base = newDraft();
    expect(
      sameDraft({
        a: base,
        b: { ...base, name: ` ${base.name} `, slug: ` ${base.slug} `, subject: ` ${base.subject} ` },
      }),
    ).toBe(true);
  });
});

describe("sendSnippet", () => {
  const origin = "https://mail.example.com";
  const variables: TemplateVariable[] = [
    { name: "name", type: "string", required: true, sample: "Ada" },
    { name: "count", type: "number", required: true, sample: 3 },
  ];

  test("prints the SDK call with the samples as variables", () => {
    expect(sendSnippet({ kind: "sdk", slug: "welcome", variables, origin })).toBe(`import { Mailer } from "@moureau/mailer";

const mailer = new Mailer({ apiKey: process.env.MAILER_API_KEY! });

const { data, error } = await mailer.emails.send({
  to: "person@example.com",
  template: "welcome",
  variables: {
    name: "Ada",
    count: 3,
  },
});`);
  });

  test("leaves the variables block out of the SDK call when no variable has a sample", () => {
    expect(
      sendSnippet({
        kind: "sdk",
        slug: "welcome",
        variables: [{ name: "note", type: "string", required: false, sample: undefined }],
        origin,
      }),
    ).toBe(`import { Mailer } from "@moureau/mailer";

const mailer = new Mailer({ apiKey: process.env.MAILER_API_KEY! });

const { data, error } = await mailer.emails.send({
  to: "person@example.com",
  template: "welcome",
});`);
  });

  test("escapes a double quote inside a string sample", () => {
    const snippet = sendSnippet({
      kind: "sdk",
      slug: "welcome",
      variables: [{ name: "name", type: "string", required: true, sample: 'He said "hi"' }],
      origin,
    });
    expect(snippet).toContain('    name: "He said \\"hi\\"",');
  });

  test("prints a fetch that posts the samples to the instance with the key as a bearer token", () => {
    expect(sendSnippet({ kind: "fetch", slug: "welcome", variables, origin })).toBe(
      [
        'const response = await fetch("https://mail.example.com/v1/emails", {',
        '  method: "POST",',
        "  headers: {",
        "    Authorization: `Bearer ${process.env.MAILER_API_KEY}`,",
        '    "Content-Type": "application/json",',
        "  },",
        "  body: JSON.stringify({",
        '    to: "person@example.com",',
        '    template: "welcome",',
        "    variables: {",
        '      name: "Ada",',
        "      count: 3,",
        "    },",
        "  }),",
        "});",
        "",
        "// { id } when the send was accepted, { error, code } when it was refused.",
        "const data = await response.json();",
      ].join("\n"),
    );
  });

  test("prints a curl command that posts the samples to the instance", () => {
    expect(sendSnippet({ kind: "curl", slug: "welcome", variables, origin })).toBe(
      [
        "curl https://mail.example.com/v1/emails \\",
        '  -H "Authorization: Bearer $MAILER_API_KEY" \\',
        '  -H "Content-Type: application/json" \\',
        `  -d '{"to":"person@example.com","template":"welcome","variables":{"name":"Ada","count":3}}'`,
      ].join("\n"),
    );
  });

  test("leaves the variables out of the curl body when no variable has a sample", () => {
    const snippet = sendSnippet({
      kind: "curl",
      slug: "welcome",
      variables: [{ name: "note", type: "string", required: false, sample: undefined }],
      origin,
    });
    expect(snippet).toEndWith(`-d '{"to":"person@example.com","template":"welcome"}'`);
  });

  test("keeps a single quote in a sample from ending the curl body", () => {
    const snippet = sendSnippet({
      kind: "curl",
      slug: "welcome",
      variables: [{ name: "name", type: "string", required: true, sample: "It's Ada" }],
      origin,
    });
    expect(snippet).toEndWith(`"variables":{"name":"It'\\''s Ada"}}'`);
  });
});
