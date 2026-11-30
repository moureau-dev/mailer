import { afterEach, beforeEach, describe, expect, setSystemTime, test } from "bun:test";
import { MailerError, type TemplateInput, type TemplateVariable } from "../../../../types";
import type { RepositoryDeps } from "../repository.ts";
import { openTemporaryDatabase } from "../../testing.ts";
import { TemplatesRepository } from "./templates.ts";

const NOW = 1_767_225_600;

function input(overrides: Partial<TemplateInput> = {}): TemplateInput {
  return {
    slug: "welcome",
    name: "Welcome",
    subject: "Hello {{name}}",
    fromAddress: "hello@example.com",
    source: "export default function Welcome() { return null; }",
    variables: [{ name: "name", type: "string", required: true, sample: "Ada" }],
    ...overrides,
  };
}

function captureError(run: () => unknown): MailerError {
  try {
    run();
  } catch (error) {
    if (error instanceof MailerError) return error;
    throw error;
  }
  throw new Error("expected the call to throw");
}

describe("TemplatesRepository", () => {
  let handles: RepositoryDeps & { close: () => void };
  let repository: TemplatesRepository;

  beforeEach(() => {
    setSystemTime(new Date(NOW * 1000));
    handles = openTemporaryDatabase();
    repository = new TemplatesRepository(handles);
  });

  afterEach(() => {
    handles.close();
    setSystemTime();
  });

  function rowCount(): number {
    return handles.db.query<{ n: number }, []>("SELECT COUNT(*) AS n FROM templates").get()?.n ?? 0;
  }

  test("create returns the stored template", () => {
    const template = input();
    const created = repository.create({ input: template, by: "u1" });

    expect(created.id).not.toBe("");
    expect(created).toMatchObject({
      slug: template.slug,
      name: template.name,
      subject: template.subject,
      fromAddress: template.fromAddress,
      source: template.source,
      variables: template.variables,
      createdBy: "u1",
      updatedBy: "u1",
    });
    expect(created.createdAt).toBe(created.updatedAt);
    expect(repository.get(created.id)).toEqual(created);
  });

  test("variables round-trip as an array of objects, nested json included", () => {
    const variables: TemplateVariable[] = [
      { name: "name", type: "string", required: true, sample: "Ada" },
      { name: "items", type: "json", required: false, sample: { list: [1, { deep: true }] } },
    ];
    const created = repository.create({ input: input({ variables }), by: "u1" });

    expect(repository.get(created.id)?.variables).toEqual(variables);
  });

  test("fromAddress left out is stored as null", () => {
    const base = input();
    const created = repository.create({
      input: {
        slug: base.slug,
        name: base.name,
        subject: base.subject,
        source: base.source,
        variables: base.variables,
      },
      by: "u1",
    });

    expect(created.fromAddress).toBeNull();
  });

  test("fromAddress given is kept", () => {
    const created = repository.create({ input: input({ fromAddress: "news@example.com" }), by: "u1" });

    expect(created.fromAddress).toBe("news@example.com");
  });

  test("get and getBySlug find a stored template", () => {
    const created = repository.create({ input: input(), by: "u1" });

    expect(repository.get(created.id)).toEqual(created);
    expect(repository.getBySlug(created.slug)).toEqual(created);
  });

  test("get and getBySlug return null for an unknown template", () => {
    expect(repository.get("missing")).toBeNull();
    expect(repository.getBySlug("missing")).toBeNull();
  });

  test("create with a taken slug throws SLUG_TAKEN and stores nothing", () => {
    repository.create({ input: input(), by: "u1" });

    const error = captureError(() => repository.create({ input: input({ name: "Again" }), by: "u2" }));

    expect(error.code).toBe("SLUG_TAKEN");
    expect(error.details).toEqual({ slug: "welcome" });
    expect(rowCount()).toBe(1);
  });

  test("update changes every editable field and keeps the creation facts", () => {
    const created = repository.create({ input: input(), by: "creator" });
    setSystemTime(new Date((NOW + 60) * 1000));

    const variables: TemplateVariable[] = [
      { name: "who", type: "string", required: true, sample: "Team" },
      { name: "meta", type: "json", required: false, sample: { count: 2 } },
    ];
    const updated = repository.update({
      id: created.id,
      input: input({
        slug: "newsletter",
        name: "Newsletter",
        subject: "Hi {{who}}",
        fromAddress: "news@example.com",
        source: "export default function Newsletter() { return null; }",
        variables,
      }),
      by: "editor",
    });

    expect(updated).toMatchObject({
      id: created.id,
      slug: "newsletter",
      name: "Newsletter",
      subject: "Hi {{who}}",
      fromAddress: "news@example.com",
      source: "export default function Newsletter() { return null; }",
      variables,
      createdBy: "creator",
      createdAt: created.createdAt,
      updatedBy: "editor",
      updatedAt: NOW + 60,
    });
  });

  test("update to the template's own slug works", () => {
    const created = repository.create({ input: input(), by: "u1" });

    const updated = repository.update({ id: created.id, input: input({ name: "Renamed" }), by: "u2" });

    expect(updated).toMatchObject({ slug: "welcome", name: "Renamed", updatedBy: "u2" });
  });

  test("update to another template's slug throws SLUG_TAKEN and changes nothing", () => {
    const first = repository.create({ input: input({ slug: "first" }), by: "u1" });
    const second = repository.create({ input: input({ slug: "second", name: "Second" }), by: "u1" });
    const before = repository.get(first.id);

    const error = captureError(() =>
      repository.update({ id: first.id, input: input({ slug: second.slug, name: "Stolen" }), by: "u2" }),
    );

    expect(error.code).toBe("SLUG_TAKEN");
    expect(error.details).toEqual({ slug: "second" });
    expect(repository.get(first.id)).toEqual(before);
  });

  test("update of an unknown id is null", () => {
    expect(repository.update({ id: "missing", input: input(), by: "u1" })).toBeNull();
  });

  test("list has no source and orders by updated time then name", () => {
    const alpha = repository.create({ input: input({ slug: "alpha", name: "Alpha" }), by: "u1" });
    const zulu = repository.create({ input: input({ slug: "zulu", name: "Zulu" }), by: "u1" });
    const charlie = repository.create({ input: input({ slug: "charlie", name: "Charlie" }), by: "u1" });
    handles.db.query("UPDATE templates SET updated_at = ? WHERE id = ?").run(200, alpha.id);
    handles.db.query("UPDATE templates SET updated_at = ? WHERE id = ?").run(300, zulu.id);
    handles.db.query("UPDATE templates SET updated_at = ? WHERE id = ?").run(200, charlie.id);

    const listed = repository.list();

    expect(listed.map((template) => template.slug)).toEqual(["zulu", "alpha", "charlie"]);
    for (const template of listed) expect("source" in template).toBe(false);
  });

  test("sources returns each template's source with its id, slug and name, by name", () => {
    const zulu = repository.create({ input: input({ slug: "zulu", name: "Zulu", source: "export default 1;" }), by: "u1" });
    const alpha = repository.create({ input: input({ slug: "alpha", name: "Alpha", source: "export default 2;" }), by: "u1" });

    expect(repository.sources()).toEqual([
      { id: alpha.id, slug: "alpha", name: "Alpha", source: "export default 2;" },
      { id: zulu.id, slug: "zulu", name: "Zulu", source: "export default 1;" },
    ]);
  });

  test("delete removes the row and returns true", () => {
    const created = repository.create({ input: input(), by: "u1" });

    expect(repository.delete(created.id)).toBe(true);
    expect(repository.get(created.id)).toBeNull();
    expect(rowCount()).toBe(0);
  });

  test("delete of an unknown id returns false", () => {
    expect(repository.delete("missing")).toBe(false);
  });
});
