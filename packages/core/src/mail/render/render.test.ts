import { mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "bun:test";
import { isMailerError } from "../../types";
import { createRenderer, DEFAULT_CACHE_DIR, sourceHash, WorkerRenderer } from "./render.ts";

const WELCOME = `
import { Body, Container, Heading, Html, Text } from "react-email";

export default function Welcome({ name, items = [] }: { name: string; items?: string[] }) {
  return (
    <Html>
      <Body>
        <Container>
          <Heading>Welcome, {name}</Heading>
          {items.map((item) => (
            <Text key={item}>Item: {item}</Text>
          ))}
        </Container>
      </Body>
    </Html>
  );
}
`;

/** A cache folder of its own, inside the package so the templates' imports resolve. */
const cacheDirs: string[] = [];
function freshCacheDir(): string {
  const parent = join(DEFAULT_CACHE_DIR, "..");
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(join(parent, "test-"));
  cacheDirs.push(dir);
  return dir;
}

const renderers: WorkerRenderer[] = [];
function renderer(options: ConstructorParameters<typeof WorkerRenderer>[0] = {}): WorkerRenderer {
  const made = createRenderer({ cacheDir: freshCacheDir(), ...options });
  renderers.push(made);
  return made;
}

afterAll(() => {
  for (const made of renderers) made.close();
  for (const dir of cacheDirs) rmSync(dir, { recursive: true, force: true });
});

async function refusal(promise: Promise<unknown>): Promise<{ code: string; message: string }> {
  try {
    await promise;
  } catch (error) {
    if (isMailerError(error)) return { code: error.code, message: error.message };
    throw error;
  }
  throw new Error("expected the render to be refused");
}

describe("rendering a template", () => {
  const shared = renderer();

  test("gives HTML and plain text with the props filled in", async () => {
    const { html, text } = await shared.render({ source: WELCOME, props: { name: "Ada" } });
    expect(html).toContain("<!DOCTYPE html");
    expect(html).toMatch(/Welcome,.*Ada/s);
    expect(text).toContain("WELCOME, ADA");
    expect(text).not.toContain("<");
  });

  test("renders structured props", async () => {
    const { text } = await shared.render({ source: WELCOME, props: { name: "Ada", items: ["one", "two"] } });
    expect(text).toContain("Item: one");
    expect(text).toContain("Item: two");
  });

  test("the same source renders differently for different props", async () => {
    const [ada, bob] = await Promise.all([
      shared.render({ source: WELCOME, props: { name: "Ada" } }),
      shared.render({ source: WELCOME, props: { name: "Bob" } }),
    ]);
    expect(ada.text).toContain("ADA");
    expect(ada.text).not.toContain("BOB");
    expect(bob.text).toContain("BOB");
    expect(bob.text).not.toContain("ADA");
  });

  test("a template may be an arrow function with no imports of its own", async () => {
    const { text } = await shared.render({
      source: `export default ({ word }: { word: string }) => <p>Plain {word}</p>;`,
      props: { word: "paragraph" },
    });
    expect(text).toContain("Plain paragraph");
  });
});

describe("a template that cannot be rendered", () => {
  const shared = renderer();

  test("a syntax error is refused with RENDER_FAILED", async () => {
    const { code, message } = await refusal(
      shared.render({ source: `export default function Broken() { return <p>unclosed; }`, props: {} }),
    );
    expect(code).toBe("RENDER_FAILED");
    expect(message.length).toBeGreaterThan(0);
  });

  test("a source with no default export is refused", async () => {
    const { code, message } = await refusal(
      shared.render({ source: `export const Named = () => <p>hello</p>;`, props: {} }),
    );
    expect(code).toBe("RENDER_FAILED");
    expect(message).toContain("default export");
  });

  test("an error thrown while rendering is refused with its message", async () => {
    const { code, message } = await refusal(
      shared.render({
        source: `export default function Throws() { throw new Error("the order has no lines"); }`,
        props: {},
      }),
    );
    expect(code).toBe("RENDER_FAILED");
    expect(message).toContain("the order has no lines");
  });

  test("an import that does not resolve is refused, without the cache path in the message", async () => {
    const { code, message } = await refusal(
      shared.render({
        source: `import missing from "a-package-that-is-not-installed";\nexport default () => <p>{String(missing)}</p>;`,
        props: {},
      }),
    );
    expect(code).toBe("RENDER_FAILED");
    expect(message).not.toContain(DEFAULT_CACHE_DIR);
    expect(message).not.toMatch(/[0-9a-f]{64}/);
  });

  test("a failed render does not stop the next one", async () => {
    await refusal(shared.render({ source: `export default 7;`, props: {} }));
    const { text } = await shared.render({ source: WELCOME, props: { name: "Ada" } });
    expect(text).toContain("ADA");
  });
});

describe("a template that never returns", () => {
  test("is cut off with RENDER_TIMEOUT, and the next render works on a fresh worker", async () => {
    const slow = renderer({ timeoutMs: 400 });
    const started = Date.now();
    const { code } = await refusal(
      slow.render({ source: `export default function Forever() { while (true) {} }`, props: {} }),
    );
    expect(code).toBe("RENDER_TIMEOUT");
    expect(Date.now() - started).toBeLessThan(3_000);
    expect(slow.generation).toBe(1);

    const { text } = await slow.render({ source: WELCOME, props: { name: "Ada" } });
    expect(text).toContain("ADA");
    expect(slow.generation).toBe(2);
  });

  test("a render waiting behind it still gets its own result", async () => {
    const slow = renderer({ timeoutMs: 400 });
    const hung = refusal(slow.render({ source: `export default function Forever() { while (true) {} }`, props: {} }));
    const waiting = slow.render({ source: WELCOME, props: { name: "Bob" } });
    expect((await hung).code).toBe("RENDER_TIMEOUT");
    expect((await waiting).text).toContain("BOB");
  });
});

/** A Tailwind template whose one paragraph carries the given classes. */
function tailwind(classes: string): string {
  return `
import { Body, Head, Html, Tailwind, Text } from "react-email";

export default function Styled({ name }: { name: string }) {
  return (
    <Html>
      <Head />
      <Tailwind config={{}}>
        <Body>
          <Text className="${classes}">Hello {name}</Text>
        </Body>
      </Tailwind>
    </Html>
  );
}
`;
}

describe("a render that fails", () => {
  test("a bad Tailwind class is refused, and does not break the templates rendered after it", async () => {
    const one = renderer();
    const good = await one.render({ source: tailwind("text-[#8898aa] p-3"), props: { name: "Ada" } });
    expect(good.html).toContain("color:rgb(136,152,170)");

    const { code } = await refusal(one.render({ source: tailwind("bg-[#] p-3"), props: { name: "Ada" } }));
    expect(code).toBe("RENDER_FAILED");

    // Tailwind keeps every class it was shown. Without a fresh worker, these two would fail as well.
    const same = await one.render({ source: tailwind("text-[#8898aa] p-3"), props: { name: "Bob" } });
    expect(same.html).toContain("color:rgb(136,152,170)");
    const fixed = await one.render({ source: tailwind("bg-[#5F51E8] p-3"), props: { name: "Ada" } });
    expect(fixed.html).toContain("background-color:rgb(95,81,232)");
  });

  test("the refusal names the class that is not a whole colour", async () => {
    const one = renderer();
    const { message } = await refusal(
      one.render({ source: tailwind("text-[16px] bg-[#] p-3"), props: { name: "Ada" } }),
    );
    expect(message).toContain("`bg-[#]`");
    expect(message).not.toContain("text-[16px]");
  });

  test("a failure while rendering costs the worker, and one while loading does not", async () => {
    const one = renderer();
    await one.render({ source: WELCOME, props: { name: "Ada" } });
    expect(one.generation).toBe(1);

    await refusal(one.render({ source: `export default function Broken( {`, props: {} }));
    await refusal(one.render({ source: `export default 7;`, props: {} }));
    await one.render({ source: WELCOME, props: { name: "Ada" } });
    expect(one.generation).toBe(1);

    await refusal(
      one.render({ source: `export default function Throws() { throw new Error("no lines"); }`, props: {} }),
    );
    await one.render({ source: WELCOME, props: { name: "Ada" } });
    expect(one.generation).toBe(2);
  });
});

describe("a renderer with a standby", () => {
  test("starts a worker before the first render and keeps a second one loaded", async () => {
    const ready = renderer({ standby: true });
    expect(ready.generation).toBe(1);

    const { text } = await ready.render({ source: WELCOME, props: { name: "Ada" } });
    expect(text).toContain("ADA");
    expect(ready.generation).toBe(2);
  });

  test("a failed render is followed at once by the spare, and a new spare is started", async () => {
    const ready = renderer({ standby: true });
    await ready.render({ source: WELCOME, props: { name: "Ada" } });
    expect(ready.generation).toBe(2);

    await refusal(ready.render({ source: tailwind("bg-[#]"), props: { name: "Ada" } }));
    const after = await ready.render({ source: tailwind("bg-[#5F51E8]"), props: { name: "Ada" } });
    expect(after.html).toContain("background-color:rgb(95,81,232)");
    // The spare took over, and a third worker was started to stand by.
    expect(ready.generation).toBe(3);
  });

  test("a closed one refuses to render and starts no worker", async () => {
    const ready = renderer({ standby: true });
    await ready.render({ source: WELCOME, props: { name: "Ada" } });
    const before = ready.generation;
    ready.close();
    expect(ready.render({ source: WELCOME, props: { name: "Ada" } })).rejects.toThrow("closed");
    expect(ready.generation).toBe(before);
  });
});

describe("the worker and its cache", () => {
  test("a source is written once however often it is rendered", async () => {
    const cacheDir = freshCacheDir();
    const cached = renderer({ cacheDir });
    await cached.render({ source: WELCOME, props: { name: "Ada" } });
    await cached.render({ source: WELCOME, props: { name: "Bob" } });
    expect(readdirSync(cacheDir)).toEqual([`${sourceHash(WELCOME)}.tsx`]);
  });

  test("one worker serves many renders of the sources it knows", async () => {
    const steady = renderer({ maxSources: 2 });
    for (const name of ["a", "b", "c", "d"]) await steady.render({ source: WELCOME, props: { name } });
    expect(steady.generation).toBe(1);
  });

  test("the worker is replaced once it has compiled its quota of sources", async () => {
    const small = renderer({ maxSources: 2 });
    const source = (word: string) => `export default () => <p>${word}</p>;`;
    await small.render({ source: source("one"), props: {} });
    await small.render({ source: source("two"), props: {} });
    expect(small.generation).toBe(1);
    const third = await small.render({ source: source("three"), props: {} });
    expect(third.text).toContain("three");
    expect(small.generation).toBe(2);
  });

  test("a closed renderer refuses to render", async () => {
    const closed = renderer();
    await closed.render({ source: WELCOME, props: { name: "Ada" } });
    closed.close();
    expect(closed.render({ source: WELCOME, props: { name: "Ada" } })).rejects.toThrow("closed");
  });

  test("refuses options that make no sense", () => {
    expect(() => createRenderer({ timeoutMs: 0 })).toThrow(RangeError);
    expect(() => createRenderer({ maxSources: 0 })).toThrow(RangeError);
  });
});

describe("sourceHash", () => {
  test("is the SHA-256 of the source in hex", () => {
    expect(sourceHash("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
