import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Db } from "../../platform/db";
import { temporaryDb } from "../../platform/db/testing.ts";
import {
  isMailerError,
  MailerError,
  type Rendered,
  type TemplateInput,
  type TemplateVariable,
  type VariableValues,
} from "../../types";
import { createRenderer, type Renderer } from "../render";
import {
  createTemplate,
  deleteTemplate,
  getTemplate,
  getTemplateBySlug,
  listTemplates,
  MAX_NAME_LENGTH,
  MAX_SLUG_LENGTH,
  MAX_SOURCE_BYTES,
  MAX_SUBJECT_LENGTH,
  MAX_VARIABLES,
  previewTemplate,
  updateTemplate,
  validateTemplateInput,
} from "./templates.ts";

const SOURCE = `export default ({ name }: { name: string }) => <p>{name}</p>;`;

function variables(): TemplateVariable[] {
  return [{ name: "name", type: "string", required: true, sample: "Ada" }];
}

function input(overrides: Partial<TemplateInput> = {}): TemplateInput {
  return {
    slug: "welcome",
    name: "Welcome",
    subject: "Hello {{name}}",
    source: SOURCE,
    variables: variables(),
    ...overrides,
  };
}

interface RenderCall {
  source: string;
  props: VariableValues;
}

class FakeRenderer implements Renderer {
  readonly calls: RenderCall[] = [];
  refuse = false;

  async render({ source, props }: { source: string; props: VariableValues }): Promise<Rendered> {
    this.calls.push({ source, props });
    if (this.refuse) {
      throw new MailerError({ code: "RENDER_FAILED", message: "the template did not render" });
    }
    return { html: "<p>" + JSON.stringify(props) + "</p>", text: JSON.stringify(props) };
  }

  close(): void {}
}

function caught(run: () => unknown): MailerError {
  try {
    run();
  } catch (error) {
    if (isMailerError(error)) return error;
    throw error;
  }
  throw new Error("expected a MailerError");
}

async function refusal(promise: Promise<unknown>): Promise<MailerError> {
  try {
    await promise;
  } catch (error) {
    if (isMailerError(error)) return error;
    throw error;
  }
  throw new Error("expected a MailerError");
}

const realRenderer = createRenderer();

afterAll(() => {
  realRenderer.close();
});

let db: Db;

beforeEach(() => {
  db = temporaryDb();
});

afterEach(() => {
  db.close();
});

describe("validateTemplateInput", () => {
  test("returns trimmed strings, keeps the source as given and does not mutate its input", () => {
    const source = "\n  const value = 1;\n";
    const original = input({ slug: "  welcome  ", name: "  Welcome  ", subject: "  Hello  ", source, variables: [] });
    const frozen = structuredClone(original);

    const tidied = validateTemplateInput({ input: original });

    expect(tidied.slug).toBe("welcome");
    expect(tidied.name).toBe("Welcome");
    expect(tidied.subject).toBe("Hello");
    expect(tidied.source).toBe(source);
    expect(tidied).not.toBe(original);
    expect(original).toEqual(frozen);
  });

  test("refuses a slug with an uppercase letter", () => {
    const error = caught(() => validateTemplateInput({ input: input({ slug: "Welcome" }) }));

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("slug");
  });

  test("refuses a slug with a leading hyphen", () => {
    const error = caught(() => validateTemplateInput({ input: input({ slug: "-welcome" }) }));

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("slug");
  });

  test("refuses a slug longer than the maximum", () => {
    const error = caught(() =>
      validateTemplateInput({ input: input({ slug: "a".repeat(MAX_SLUG_LENGTH + 1) }) }),
    );

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("slug");
  });

  test("refuses an empty name", () => {
    const error = caught(() => validateTemplateInput({ input: input({ name: "   " }) }));

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("name");
  });

  test("refuses a name longer than the maximum", () => {
    const error = caught(() =>
      validateTemplateInput({ input: input({ name: "a".repeat(MAX_NAME_LENGTH + 1) }) }),
    );

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("name");
  });

  test("refuses an empty subject", () => {
    const error = caught(() => validateTemplateInput({ input: input({ subject: "   " }) }));

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("subject");
  });

  test("refuses a subject longer than the maximum", () => {
    const error = caught(() =>
      validateTemplateInput({ input: input({ subject: "a".repeat(MAX_SUBJECT_LENGTH + 1), variables: [] }) }),
    );

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("subject");
  });

  test("refuses a subject with a line feed", () => {
    const error = caught(() => validateTemplateInput({ input: input({ subject: "Hello\nWorld", variables: [] }) }));

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("subject");
  });

  test("refuses an empty source", () => {
    const error = caught(() => validateTemplateInput({ input: input({ source: " \n\t " }) }));

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("source");
  });

  test("refuses a source over the byte limit even when it is under the character limit", () => {
    const source = "é".repeat(MAX_SOURCE_BYTES / 2 + 1);
    expect(source.length).toBeLessThan(MAX_SOURCE_BYTES);

    const error = caught(() => validateTemplateInput({ input: input({ source }) }));

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("source");
  });

  test("refuses more variables than the maximum", () => {
    const many = Array.from({ length: MAX_VARIABLES + 1 }, (_, index) => ({
      name: `v${index}`,
      type: "string" as const,
      required: false,
      sample: undefined,
    }));

    const error = caught(() =>
      validateTemplateInput({ input: input({ variables: many, subject: "Hello" }) }),
    );

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.field).toBe("variables");
  });

  test("refuses a duplicate variable name", () => {
    const duplicate: TemplateVariable = { name: "name", type: "string", required: false, sample: undefined };

    const error = caught(() =>
      validateTemplateInput({ input: input({ variables: [duplicate, { ...duplicate }] }) }),
    );

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(error.details.variable).toBe("name");
  });

  test("refuses a subject that names an undeclared variable", () => {
    const error = caught(() =>
      validateTemplateInput({ input: input({ subject: "Hello {{missing}}", variables: [] }) }),
    );

    expect(error.code).toBe("UNDECLARED_PLACEHOLDER");
    expect(error.details.variable).toBe("missing");
  });

  test("refuses a malformed From address", () => {
    const error = caught(() => validateTemplateInput({ input: input({ fromAddress: "not an address" }) }));

    expect(error.code).toBe("INVALID_ADDRESS");
  });

  test("refuses a From address outside the allowed domains", () => {
    const error = caught(() =>
      validateTemplateInput({ input: input({ fromAddress: "ada@example.com" }), fromDomains: ["mailer.test"] }),
    );

    expect(error.code).toBe("INVALID_FROM_DOMAIN");
  });

  test("accepts a slug of exactly the maximum length", () => {
    const slug = "a".repeat(MAX_SLUG_LENGTH);

    expect(validateTemplateInput({ input: input({ slug }) }).slug).toBe(slug);
  });

  test("accepts a name of exactly the maximum length", () => {
    const name = "a".repeat(MAX_NAME_LENGTH);

    expect(validateTemplateInput({ input: input({ name }) }).name).toBe(name);
  });

  test("accepts a subject of exactly the maximum length", () => {
    const subject = "a".repeat(MAX_SUBJECT_LENGTH);

    expect(validateTemplateInput({ input: input({ subject, variables: [] }) }).subject).toBe(subject);
  });

  test("accepts exactly the maximum number of variables", () => {
    const many = Array.from({ length: MAX_VARIABLES }, (_, index) => ({
      name: `v${index}`,
      type: "string" as const,
      required: false,
      sample: undefined,
    }));

    expect(validateTemplateInput({ input: input({ variables: many, subject: "Hello" }) }).variables).toHaveLength(
      MAX_VARIABLES,
    );
  });

  test("normalises the From address", () => {
    const tidied = validateTemplateInput({ input: input({ fromAddress: "Ana <ANA@Example.com>" }) });

    expect(tidied.fromAddress).toBe("Ana <ana@example.com>");
  });

  test("turns an empty From address into null", () => {
    expect(validateTemplateInput({ input: input({ fromAddress: "   " }) }).fromAddress).toBeNull();
    expect(validateTemplateInput({ input: input({ fromAddress: null }) }).fromAddress).toBeNull();
  });

  test("accepts any well formed domain when no domains are given", () => {
    const tidied = validateTemplateInput({ input: input({ fromAddress: "ada@somewhere.test" }) });

    expect(tidied.fromAddress).toBe("ada@somewhere.test");
  });
});

describe("createTemplate", () => {
  test("renders with the samples and stores the template with its creator", async () => {
    const renderer = new FakeRenderer();

    const created = await createTemplate({ db, renderer, input: input(), by: "user-1" });

    expect(renderer.calls).toHaveLength(1);
    expect(renderer.calls[0]?.source).toBe(SOURCE);
    expect(renderer.calls[0]?.props).toEqual({ name: "Ada" });
    expect(created.slug).toBe("welcome");
    expect(created.createdBy).toBe("user-1");
    expect(getTemplate({ db, id: created.id }).createdBy).toBe("user-1");
  });

  test("stores nothing when the renderer refuses", async () => {
    const renderer = new FakeRenderer();
    renderer.refuse = true;

    const error = await refusal(createTemplate({ db, renderer, input: input(), by: "user-1" }));

    expect(error.code).toBe("RENDER_FAILED");
    expect(listTemplates({ db })).toEqual([]);
  });

  test("never calls the renderer for invalid input", async () => {
    const renderer = new FakeRenderer();

    const error = await refusal(
      createTemplate({ db, renderer, input: input({ slug: "Not valid" }), by: "user-1" }),
    );

    expect(error.code).toBe("INVALID_TEMPLATE");
    expect(renderer.calls).toHaveLength(0);
    expect(listTemplates({ db })).toEqual([]);
  });

  test("refuses a second template with the same slug", async () => {
    const renderer = new FakeRenderer();
    await createTemplate({ db, renderer, input: input(), by: "user-1" });

    const error = await refusal(
      createTemplate({ db, renderer, input: input({ name: "Another" }), by: "user-2" }),
    );

    expect(error.code).toBe("SLUG_TAKEN");
    expect(listTemplates({ db })).toHaveLength(1);
  });
});

describe("updateTemplate", () => {
  test("replaces the fields and sets updatedBy", async () => {
    const renderer = new FakeRenderer();
    const created = await createTemplate({ db, renderer, input: input(), by: "user-1" });
    const replacement = input({
      slug: "welcome-two",
      name: "Welcome two",
      subject: "Hello again {{name}}",
      source: "export default () => <p>again</p>;",
      fromAddress: "ada@example.com",
    });

    const updated = await updateTemplate({
      db,
      renderer,
      id: created.id,
      input: replacement,
      by: "user-2",
    });

    expect(updated.id).toBe(created.id);
    expect(updated.slug).toBe("welcome-two");
    expect(updated.name).toBe("Welcome two");
    expect(updated.subject).toBe("Hello again {{name}}");
    expect(updated.source).toBe("export default () => <p>again</p>;");
    expect(updated.fromAddress).toBe("ada@example.com");
    expect(updated.createdBy).toBe("user-1");
    expect(updated.updatedBy).toBe("user-2");
  });

  test("leaves the stored template unchanged when the renderer refuses", async () => {
    const renderer = new FakeRenderer();
    const created = await createTemplate({ db, renderer, input: input(), by: "user-1" });
    renderer.refuse = true;

    const error = await refusal(
      updateTemplate({
        db,
        renderer,
        id: created.id,
        input: input({ slug: "changed", name: "Changed" }),
        by: "user-2",
      }),
    );

    expect(error.code).toBe("RENDER_FAILED");
    const stored = getTemplate({ db, id: created.id });
    expect(stored.slug).toBe("welcome");
    expect(stored.name).toBe("Welcome");
    expect(stored.updatedBy).toBe("user-1");
  });

  test("refuses an unknown id without calling the renderer", async () => {
    const renderer = new FakeRenderer();

    const error = await refusal(
      updateTemplate({ db, renderer, id: "missing", input: input(), by: "user-2" }),
    );

    expect(error.code).toBe("TEMPLATE_NOT_FOUND");
    expect(error.details.id).toBe("missing");
    expect(renderer.calls).toHaveLength(0);
  });
});

describe("getTemplate", () => {
  test("returns the stored template", async () => {
    const renderer = new FakeRenderer();
    const created = await createTemplate({ db, renderer, input: input(), by: "user-1" });

    expect(getTemplate({ db, id: created.id })).toEqual(created);
  });

  test("refuses an unknown id", () => {
    const error = caught(() => getTemplate({ db, id: "missing" }));

    expect(error.code).toBe("TEMPLATE_NOT_FOUND");
    expect(error.details.id).toBe("missing");
  });
});

describe("getTemplateBySlug", () => {
  test("returns the stored template", async () => {
    const renderer = new FakeRenderer();
    const created = await createTemplate({ db, renderer, input: input(), by: "user-1" });

    expect(getTemplateBySlug({ db, slug: "welcome" })).toEqual(created);
  });

  test("refuses an unknown slug", () => {
    const error = caught(() => getTemplateBySlug({ db, slug: "missing" }));

    expect(error.code).toBe("TEMPLATE_NOT_FOUND");
    expect(error.details.slug).toBe("missing");
  });
});

describe("deleteTemplate", () => {
  test("removes the template", async () => {
    const renderer = new FakeRenderer();
    const created = await createTemplate({ db, renderer, input: input(), by: "user-1" });

    deleteTemplate({ db, id: created.id });

    expect(db.templates.get(created.id)).toBeNull();
    const error = caught(() => getTemplate({ db, id: created.id }));
    expect(error.code).toBe("TEMPLATE_NOT_FOUND");
  });

  test("refuses an unknown id", () => {
    const error = caught(() => deleteTemplate({ db, id: "missing" }));

    expect(error.code).toBe("TEMPLATE_NOT_FOUND");
    expect(error.details.id).toBe("missing");
  });
});

describe("listTemplates", () => {
  test("returns summaries without the source", async () => {
    const renderer = new FakeRenderer();
    await createTemplate({ db, renderer, input: input(), by: "user-1" });

    const [summary] = listTemplates({ db });
    if (summary === undefined) throw new Error("the template was not listed");

    expect(summary.slug).toBe("welcome");
    expect("source" in summary).toBe(false);
  });
});

describe("previewTemplate", () => {
  test("uses the samples when no values are given", async () => {
    const renderer = new FakeRenderer();

    const preview = await previewTemplate({
      renderer,
      source: SOURCE,
      subject: "Hello {{name}}",
      variables: variables(),
    });

    expect(renderer.calls[0]?.props).toEqual({ name: "Ada" });
    expect(preview.subject).toBe("Hello Ada");
  });

  test("uses the given values", async () => {
    const renderer = new FakeRenderer();

    const preview = await previewTemplate({
      renderer,
      source: SOURCE,
      subject: "Hello {{name}}",
      variables: variables(),
      values: { name: "Grace" },
    });

    expect(renderer.calls[0]?.props).toEqual({ name: "Grace" });
    expect(preview.html).toContain("Grace");
    expect(preview.text).toContain("Grace");
    expect(preview.subject).toBe("Hello Grace");
  });

  test("refuses a missing required value", async () => {
    const renderer = new FakeRenderer();

    const error = await refusal(
      previewTemplate({
        renderer,
        source: SOURCE,
        subject: "Hello {{name}}",
        variables: variables(),
        values: {},
      }),
    );

    expect(error.code).toBe("MISSING_VARIABLE");
    expect(error.details.variable).toBe("name");
    expect(renderer.calls).toHaveLength(0);
  });

  test("refuses an undeclared subject placeholder before rendering", async () => {
    const renderer = new FakeRenderer();

    const error = await refusal(
      previewTemplate({
        renderer,
        source: SOURCE,
        subject: "Hello {{missing}}",
        variables: [],
      }),
    );

    expect(error.code).toBe("UNDECLARED_PLACEHOLDER");
    expect(error.details.variable).toBe("missing");
    expect(renderer.calls).toHaveLength(0);
  });
});

describe("the real renderer", () => {
  const REAL_SOURCE = `
import { Body, Container, Heading, Html } from "react-email";

export default function Welcome({ name }: { name: string }) {
  return (
    <Html>
      <Body>
        <Container>
          <Heading>Welcome, {name}</Heading>
        </Container>
      </Body>
    </Html>
  );
}
`;

  test("stores a template that renders and refuses a source with a syntax error", async () => {
    const real = input({ source: REAL_SOURCE, subject: "Hello {{name}}" });

    const created = await createTemplate({ db, renderer: realRenderer, input: real, by: "user-1" });

    expect(created.id).toBeString();
    expect(listTemplates({ db })).toHaveLength(1);

    const error = await refusal(
      createTemplate({
        db,
        renderer: realRenderer,
        input: input({ slug: "broken", name: "Broken", source: "export default function Broken() { return <p>unclosed; }" }),
        by: "user-1",
      }),
    );

    expect(error.code).toBe("RENDER_FAILED");
    expect(listTemplates({ db })).toHaveLength(1);
  });
});
