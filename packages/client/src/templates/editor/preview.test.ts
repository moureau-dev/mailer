import { afterEach, describe, expect, test, vi } from "bun:test";
import { copyText, debounced, frameDocument, frameWidth, PREVIEW_TABS } from "./preview.ts";

type PendingRun = {
  input: string;
  resolve: (value: string) => void;
  reject: (error: unknown) => void;
};

function controlled() {
  const pending: PendingRun[] = [];
  function run(input: string): Promise<string> {
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    pending.push({ input, resolve, reject });
    return promise;
  }
  return { pending, run };
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`no item at ${index}`);
  return item;
}

describe("PREVIEW_TABS", () => {
  test("lists the four views in the order the tabs show them", () => {
    expect(PREVIEW_TABS).toEqual([
      { tab: "preview", label: "Preview" },
      { tab: "html", label: "HTML" },
      { tab: "text", label: "Plain text" },
      { tab: "react", label: "React" },
    ]);
  });
});

describe("frameWidth", () => {
  test("is 100% on desktop", () => {
    expect(frameWidth("desktop")).toBe("100%");
  });

  test("is 375px on mobile", () => {
    expect(frameWidth("mobile")).toBe("375px");
  });
});

describe("copyText", () => {
  const values = { html: "<p>Hello</p>", text: "Hello", source: "export default function Email() {}" };

  test("preview copies the HTML", () => {
    expect(copyText({ tab: "preview", ...values })).toBe(values.html);
  });

  test("html copies the HTML", () => {
    expect(copyText({ tab: "html", ...values })).toBe(values.html);
  });

  test("text copies the plain text", () => {
    expect(copyText({ tab: "text", ...values })).toBe(values.text);
  });

  test("react copies the source", () => {
    expect(copyText({ tab: "react", ...values })).toBe(values.source);
  });

  test("preview copies nothing when the HTML is empty", () => {
    expect(copyText({ tab: "preview", html: "", text: values.text, source: values.source })).toBeNull();
  });

  test("html copies nothing when the HTML is empty", () => {
    expect(copyText({ tab: "html", html: "", text: values.text, source: values.source })).toBeNull();
  });

  test("text copies nothing when the plain text is empty", () => {
    expect(copyText({ tab: "text", html: values.html, text: "", source: values.source })).toBeNull();
  });

  test("react copies nothing when the source is empty", () => {
    expect(copyText({ tab: "react", html: values.html, text: values.text, source: "" })).toBeNull();
  });
});

describe("frameDocument", () => {
  const FONT = "<style>:where(body){font-family:Arial,Helvetica,sans-serif}</style>";

  test("puts the base tag and the default font right after a plain head", () => {
    expect(frameDocument("<html><head><title>x</title></head><body></body></html>")).toBe(
      `<html><head><base target="_blank">${FONT}<title>x</title></head><body></body></html>`,
    );
  });

  test("puts them after a head with attributes in any letter case", () => {
    expect(frameDocument('<!doctype html><HTML><HEAD lang="en"><meta charset="utf-8"></HEAD><BODY></BODY></HTML>')).toBe(
      `<!doctype html><HTML><HEAD lang="en"><base target="_blank">${FONT}<meta charset="utf-8"></HEAD><BODY></BODY></HTML>`,
    );
  });

  test("puts them at the start when there is no head", () => {
    expect(frameDocument("<p>Hello</p>")).toBe(`<base target="_blank">${FONT}<p>Hello</p>`);
  });

  test("a document that already has a base tag keeps it and gets no second one", () => {
    const result = frameDocument('<html><head><base href="x"></head><body></body></html>');
    expect(result).toBe(`<html><head>${FONT}<base href="x"></head><body></body></html>`);
    expect(result.match(/<base\b/gi)).toHaveLength(1);
  });

  test("the default font comes before the email's own styles and has no specificity, so theirs win", () => {
    const result = frameDocument("<html><head><style>body{font-family:Georgia}</style></head><body></body></html>");
    expect(result.indexOf(FONT)).toBeLessThan(result.indexOf("body{font-family:Georgia}"));
    expect(FONT).toContain(":where(body)");
  });
});

describe("debounced", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test("three quick calls run once, with the last input", async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const feed = debounced<string, string>({
      delayMs: 10,
      run: (input) => {
        calls.push(input);
        return Promise.resolve(input);
      },
      onResult: () => undefined,
      onError: () => undefined,
    });

    feed.call("first");
    vi.advanceTimersByTime(2);
    feed.call("second");
    vi.advanceTimersByTime(2);
    feed.call("third");
    vi.advanceTimersByTime(10);
    await settle();

    expect(calls).toEqual(["third"]);
  });

  test("a call after the quiet period runs again", async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const feed = debounced<string, string>({
      delayMs: 10,
      run: (input) => {
        calls.push(input);
        return Promise.resolve(input);
      },
      onResult: () => undefined,
      onError: () => undefined,
    });

    feed.call("first");
    vi.advanceTimersByTime(10);
    await settle();
    feed.call("second");
    vi.advanceTimersByTime(10);
    await settle();

    expect(calls).toEqual(["first", "second"]);
  });

  test("drops the result of a run a newer one overtook", async () => {
    vi.useFakeTimers();
    const { pending, run } = controlled();
    const results: string[] = [];
    const feed = debounced<string, string>({
      delayMs: 10,
      run,
      onResult: (result) => {
        results.push(result);
      },
      onError: () => undefined,
    });

    feed.call("first");
    vi.advanceTimersByTime(10);
    await settle();
    feed.call("second");
    vi.advanceTimersByTime(10);
    await settle();
    expect(pending).toHaveLength(2);

    at(pending, 1).resolve("second result");
    await settle();
    at(pending, 0).resolve("first result");
    await settle();

    expect(results).toEqual(["second result"]);
  });

  test("drops the error of a run a newer one overtook", async () => {
    vi.useFakeTimers();
    const { pending, run } = controlled();
    const errors: unknown[] = [];
    const feed = debounced<string, string>({
      delayMs: 10,
      run,
      onResult: () => undefined,
      onError: (error) => {
        errors.push(error);
      },
    });

    feed.call("first");
    vi.advanceTimersByTime(10);
    await settle();
    feed.call("second");
    vi.advanceTimersByTime(10);
    await settle();
    expect(pending).toHaveLength(2);

    at(pending, 0).reject(new Error("first failed"));
    await settle();

    expect(errors).toEqual([]);
  });

  test("reports the error of the latest run", async () => {
    vi.useFakeTimers();
    const { pending, run } = controlled();
    const errors: unknown[] = [];
    const feed = debounced<string, string>({
      delayMs: 10,
      run,
      onResult: () => undefined,
      onError: (error) => {
        errors.push(error);
      },
    });

    feed.call("only");
    vi.advanceTimersByTime(10);
    await settle();
    const failure = new Error("render failed");
    at(pending, 0).reject(failure);
    await settle();

    expect(errors).toEqual([failure]);
  });

  test("cancel before the delay means run is never called", async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const feed = debounced<string, string>({
      delayMs: 10,
      run: (input) => {
        calls.push(input);
        return Promise.resolve(input);
      },
      onResult: () => undefined,
      onError: () => undefined,
    });

    feed.call("first");
    feed.cancel();
    vi.advanceTimersByTime(10);
    await settle();

    expect(calls).toEqual([]);
  });

  test("cancel during a run drops its result", async () => {
    vi.useFakeTimers();
    const { pending, run } = controlled();
    const results: string[] = [];
    const feed = debounced<string, string>({
      delayMs: 10,
      run,
      onResult: (result) => {
        results.push(result);
      },
      onError: () => undefined,
    });

    feed.call("first");
    vi.advanceTimersByTime(10);
    await settle();
    expect(pending).toHaveLength(1);

    feed.cancel();
    at(pending, 0).resolve("first result");
    await settle();

    expect(results).toEqual([]);
  });
});
