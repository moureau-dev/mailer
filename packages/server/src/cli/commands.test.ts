import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { createKey, verifyKey } from "@mailer/core/mail/keys";
import type { Renderer } from "@mailer/core/mail/render";
import { MemoryTransport } from "@mailer/core/mail/smtp";
import { Db, temporaryDatabasePath } from "@mailer/core/platform/db";
import type { EmailInput, Rendered, TemplateInput, VariableValues } from "@mailer/core/types";
import { runCommand, USAGE } from "./commands.ts";

class FakeRenderer implements Renderer {
  readonly calls: { source: string; props: VariableValues }[] = [];

  async render({ source, props }: { source: string; props: VariableValues }): Promise<Rendered> {
    this.calls.push({ source, props });
    return { html: `<p>${JSON.stringify(props)}</p>`, text: JSON.stringify(props) };
  }

  close(): void {}
}

const WELCOME: TemplateInput = {
  slug: "welcome",
  name: "Welcome",
  subject: "Hello {{name}}",
  source: "export default function Welcome() { return null; }",
  variables: [{ name: "name", type: "string", required: true, sample: "Ada" }],
};

const STATS: TemplateInput = {
  slug: "stats",
  name: "Stats",
  subject: "Your stats",
  source: "export default function Stats() { return null; }",
  variables: [
    { name: "count", type: "number", required: true, sample: 1 },
    { name: "vip", type: "boolean", required: true, sample: false },
    { name: "meta", type: "json", required: true, sample: {} },
  ],
};

const BASE_EMAIL: EmailInput = {
  apiKeyId: null,
  apiKeyName: null,
  sentBy: null,
  templateSlug: null,
  fromAddress: "noreply@example.com",
  recipients: { to: ["ana@example.com"], cc: [], bcc: [] },
  subject: "Hello",
  status: "sent",
  error: null,
  messageId: null,
};

interface Harness {
  path: string;
  env: Record<string, string | undefined>;
  out: string[];
  err: string[];
  transport: MemoryTransport;
  renderer: FakeRenderer;
  run: (argv: string[]) => Promise<number>;
  runWithEnv: (options: { argv: string[]; env: Record<string, string | undefined> }) => Promise<number>;
}

function harness(): Harness {
  const path = temporaryDatabasePath();
  const env = {
    DATABASE_PATH: path,
    MAILER_FROM_DOMAINS: "example.com",
    MAILER_DEFAULT_FROM: "Mailer <noreply@example.com>",
    SMTP_HOST: "relay.invalid",
  };
  const out: string[] = [];
  const err: string[] = [];
  const transport = new MemoryTransport();
  const renderer = new FakeRenderer();

  const runWithEnv = ({
    argv,
    env: overrides,
  }: {
    argv: string[];
    env: Record<string, string | undefined>;
  }) =>
    runCommand({
      argv,
      env: { ...env, ...overrides },
      io: { out: (line) => out.push(line), err: (line) => err.push(line) },
      factories: { renderer: () => renderer, transport: () => transport },
    });

  return {
    path,
    env,
    out,
    err,
    transport,
    renderer,
    run: (argv) => runWithEnv({ argv, env: {} }),
    runWithEnv: ({ argv, env: overrides }) => runWithEnv({ argv, env: overrides }),
  };
}

function seedTemplate({ path, input = WELCOME }: { path: string; input?: TemplateInput }): void {
  const db = new Db(path);
  try {
    db.templates.create({ input, by: "test" });
  } finally {
    db.close();
  }
}

afterEach(() => {
  setSystemTime();
});

describe("keys", () => {
  test("keys create prints only the secret and stores the key", async () => {
    const h = harness();

    expect(await h.run(["keys", "create", "ci"])).toBe(0);

    expect(h.out).toHaveLength(1);
    const secret = h.out[0]!;
    expect(secret.startsWith("mlr_")).toBe(true);

    const db = new Db(h.path);
    try {
      const keys = db.apiKeys.list();
      expect(keys).toHaveLength(1);
      expect(keys[0]).toMatchObject({ name: "ci", createdBy: "cli" });
      expect(verifyKey({ db, secret })?.id).toBe(keys[0]!.id);
    } finally {
      db.close();
    }
  });

  test("keys list prints each key newest first and never a secret or a hash", async () => {
    const h = harness();
    const db = new Db(h.path);
    try {
      setSystemTime(new Date(1_000_000 * 1000));
      const older = db.apiKeys.create({ name: "older", prefix: "mlr_older", hash: "hash-of-older", by: "cli" });
      setSystemTime(new Date(2_000_000 * 1000));
      const newer = db.apiKeys.create({ name: "newer", prefix: "mlr_newer", hash: "hash-of-newer", by: "cli" });
      setSystemTime();

      expect(await h.run(["keys", "list"])).toBe(0);

      expect(h.out).toHaveLength(2);
      expect(h.out[0]).toContain(newer.id);
      expect(h.out[0]).toContain("mlr_newer");
      expect(h.out[0]).toContain("newer");
      expect(h.out[1]).toContain(older.id);
      expect(h.out[1]).toContain("mlr_older");
      expect(h.out.join("\n")).not.toContain("hash-of-older");
      expect(h.out.join("\n")).not.toContain("hash-of-newer");
    } finally {
      db.close();
    }
  });

  test("keys list with no keys prints nothing", async () => {
    const h = harness();

    expect(await h.run(["keys", "list"])).toBe(0);

    expect(h.out).toEqual([]);
  });

  test("keys rotate prints a different secret and the old one stops verifying", async () => {
    const h = harness();
    const db = new Db(h.path);
    try {
      const issued = createKey({ db, name: "ci", by: "test" });
      expect(await h.run(["keys", "rotate", issued.key.id])).toBe(0);

      expect(h.out).toHaveLength(1);
      const rotated = h.out[0]!;
      expect(rotated).not.toBe(issued.secret);
      expect(verifyKey({ db, secret: issued.secret })).toBeNull();
      expect(verifyKey({ db, secret: rotated })?.id).toBe(issued.key.id);
      expect(h.err.join("\n")).toContain(`rotated key ${issued.key.id}`);
    } finally {
      db.close();
    }
  });

  test("keys rotate an unknown id is refused with KEY_NOT_FOUND", async () => {
    const h = harness();

    expect(await h.run(["keys", "rotate", "missing"])).toBe(1);

    expect(h.err.join("\n")).toContain("KEY_NOT_FOUND");
  });

  test("keys delete removes the key and deleting it again is refused", async () => {
    const h = harness();
    const db = new Db(h.path);
    try {
      const issued = createKey({ db, name: "ci", by: "test" });
      expect(await h.run(["keys", "delete", issued.key.id])).toBe(0);

      expect(h.out).toEqual([`deleted key ${issued.key.id}`]);
      expect(db.apiKeys.get(issued.key.id)).toBeNull();
      expect(await h.run(["keys", "delete", issued.key.id])).toBe(1);
    } finally {
      db.close();
    }
  });
});

describe("usage", () => {
  test("keys with no subcommand, keys create with no name and an unknown command are exit 2", async () => {
    for (const argv of [["keys"], ["keys", "create"], ["frobnicate"]]) {
      const h = harness();
      expect(await h.run(argv)).toBe(2);
      expect(h.err.join("\n")).toContain(USAGE);
    }
  });
});

describe("send", () => {
  test("sends a template to one address and logs it as the command line", async () => {
    const h = harness();
    seedTemplate({ path: h.path });

    expect(await h.run(["send", "--to", "ana@example.com", "--template", "welcome", "--var", "name=Ada"])).toBe(0);

    expect(h.transport.sent).toHaveLength(1);
    expect(h.transport.sent[0]!.to).toEqual(["ana@example.com"]);

    const db = new Db(h.path);
    try {
      const row = db.emails.list().items[0]!;
      expect(row.sentBy).toBe("cli");
      expect(h.out).toEqual([`sent ${row.id}`]);
    } finally {
      db.close();
    }
  });

  test("two --to flags reach both addresses", async () => {
    const h = harness();
    seedTemplate({ path: h.path });

    expect(
      await h.run([
        "send",
        "--to",
        "a@example.com",
        "--to",
        "b@example.com",
        "--template",
        "welcome",
        "--var",
        "name=Ada",
      ]),
    ).toBe(0);

    expect(h.transport.sent[0]!.to).toEqual(["a@example.com", "b@example.com"]);
  });

  test("raw content is sent with its subject and html", async () => {
    const h = harness();

    expect(await h.run(["send", "--to", "ana@example.com", "--subject", "Hi", "--html", "<p>x</p>"])).toBe(0);

    expect(h.transport.sent[0]).toMatchObject({ subject: "Hi", html: "<p>x</p>" });
  });

  test("--var converts number, boolean and json values to their declared types", async () => {
    const h = harness();
    seedTemplate({ path: h.path, input: STATS });

    expect(
      await h.run([
        "send",
        "--to",
        "ana@example.com",
        "--template",
        "stats",
        "--var",
        "count=3",
        "--var",
        "vip=true",
        "--var",
        'meta={"a":[1,2]}',
      ]),
    ).toBe(0);

    expect(h.renderer.calls).toHaveLength(1);
    expect(h.renderer.calls[0]!.props).toEqual({ count: 3, vip: true, meta: { a: [1, 2] } });
  });

  test("bad json for a json variable is exit 2", async () => {
    const h = harness();
    seedTemplate({ path: h.path, input: STATS });

    expect(
      await h.run(["send", "--to", "ana@example.com", "--template", "stats", "--var", "meta={oops"]),
    ).toBe(2);

    expect(h.err.join("\n")).toContain("meta");
    expect(h.transport.sent).toEqual([]);
  });

  test("a number variable given text is refused with INVALID_VARIABLE", async () => {
    const h = harness();
    seedTemplate({ path: h.path, input: STATS });

    expect(
      await h.run([
        "send",
        "--to",
        "ana@example.com",
        "--template",
        "stats",
        "--var",
        "count=abc",
        "--var",
        "vip=false",
        "--var",
        "meta={}",
      ]),
    ).toBe(1);

    expect(h.err.join("\n")).toContain("INVALID_VARIABLE");
  });

  test("without MAILER_FROM_DOMAINS the command is refused and nothing is sent", async () => {
    const h = harness();
    seedTemplate({ path: h.path });

    expect(
      await h.runWithEnv({
        argv: ["send", "--to", "ana@example.com", "--template", "welcome", "--var", "name=Ada"],
        env: { MAILER_FROM_DOMAINS: undefined },
      }),
    ).toBe(1);

    expect(h.err.join("\n")).toContain("MAILER_FROM_DOMAINS");
    expect(h.transport.sent).toEqual([]);
  });

  test("a missing required variable is refused with MISSING_VARIABLE", async () => {
    const h = harness();
    seedTemplate({ path: h.path });

    expect(await h.run(["send", "--to", "ana@example.com", "--template", "welcome"])).toBe(1);

    expect(h.err.join("\n")).toContain("MISSING_VARIABLE");
  });

  test("an unknown template is refused with TEMPLATE_NOT_FOUND", async () => {
    const h = harness();

    expect(
      await h.run(["send", "--to", "ana@example.com", "--template", "missing", "--var", "name=Ada"]),
    ).toBe(1);

    expect(h.err.join("\n")).toContain("TEMPLATE_NOT_FOUND");
  });

  test("send with no --to is exit 2", async () => {
    const h = harness();

    expect(await h.run(["send", "--template", "welcome", "--var", "name=Ada"])).toBe(2);

    expect(h.err.join("\n")).toContain(USAGE);
  });
});

describe("render", () => {
  test("renders the html with the sample values", async () => {
    const h = harness();
    seedTemplate({ path: h.path });

    expect(await h.run(["render", "--template", "welcome"])).toBe(0);

    expect(h.out).toHaveLength(1);
    expect(h.out[0]).toContain('"name":"Ada"');
  });

  test("--var replaces the sample values", async () => {
    const h = harness();
    seedTemplate({ path: h.path });

    expect(await h.run(["render", "--template", "welcome", "--var", "name=Bob"])).toBe(0);

    expect(h.out[0]).toContain('"name":"Bob"');
  });

  test("--text prints the plain text", async () => {
    const h = harness();
    seedTemplate({ path: h.path });

    expect(await h.run(["render", "--template", "welcome", "--var", "name=Bob", "--text"])).toBe(0);

    expect(h.out).toEqual([JSON.stringify({ name: "Bob" })]);
  });

  test("an unknown template is exit 1", async () => {
    const h = harness();

    expect(await h.run(["render", "--template", "missing"])).toBe(1);

    expect(h.err.join("\n")).toContain("TEMPLATE_NOT_FOUND");
  });

  test("render and keys list work with no SMTP or From variables", async () => {
    const h = harness();
    seedTemplate({ path: h.path });
    const env = { SMTP_HOST: undefined, MAILER_FROM_DOMAINS: undefined, MAILER_DEFAULT_FROM: undefined };

    expect(await h.runWithEnv({ argv: ["keys", "list"], env })).toBe(0);
    expect(await h.runWithEnv({ argv: ["render", "--template", "welcome"], env })).toBe(0);

    expect(h.out).toHaveLength(1);
    expect(h.out[0]).toContain('"name":"Ada"');
  });
});

describe("prune", () => {
  test("removes rows past the retention and leaves newer ones", async () => {
    const h = harness();
    const now = Math.floor(Date.now() / 1000);
    const db = new Db(h.path);
    let freshId: string;
    try {
      db.emails.insert({ email: { ...BASE_EMAIL, subject: "old" }, at: now - 91 * 86_400 });
      freshId = db.emails.insert({ email: { ...BASE_EMAIL, subject: "fresh" }, at: now - 1 }).id;
    } finally {
      db.close();
    }

    expect(await h.run(["prune"])).toBe(0);

    expect(h.out).toEqual(["pruned 1 emails and 0 sessions"]);

    const after = new Db(h.path);
    try {
      expect(after.emails.list().items.map((row) => row.id)).toEqual([freshId]);
    } finally {
      after.close();
    }
  });
});
