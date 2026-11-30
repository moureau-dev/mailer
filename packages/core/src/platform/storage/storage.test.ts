import { describe, expect, test } from "bun:test";
import { MemoryStorage, baseboxStorage } from "./storage.ts";

const publicKey = `bb_anon_${Buffer.from(
  JSON.stringify({ organization_id: "org", project_id: "proj" }),
).toString("base64")}`;

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

function recordingFetch(respond: (input: string, init?: RequestInit) => Response): {
  fetch: Fetch;
  calls: { input: string; init?: RequestInit }[];
} {
  const calls: { input: string; init?: RequestInit }[] = [];
  return {
    calls,
    fetch: async (input, init) => {
      calls.push({ input, init });
      return respond(input, init);
    },
  };
}

const respondWith = (headers: Record<string, string>, status = 200): Fetch =>
  recordingFetch(
    () => new Response(null, { status, headers }),
  ).fetch;

const request = {
  sessionId: "session-1",
  filename: "logo.png",
  mimeType: "image/png",
  sizeBytes: 1234,
};

describe("baseboxStorage stat", () => {
  test("returns the type and the size of a 200", async () => {
    const storage = baseboxStorage({
      publicKey,
      fetch: respondWith({ "content-type": "image/png", "content-length": "1234" }),
    });

    expect(await storage.stat("https://cdn.example.com/logo.png")).toEqual({
      mimeType: "image/png",
      sizeBytes: 1234,
    });
  });

  test("drops content-type parameters and lowercases the type", async () => {
    const storage = baseboxStorage({
      publicKey,
      fetch: respondWith({ "content-type": "IMAGE/PNG; charset=binary", "content-length": "7" }),
    });

    expect(await storage.stat("https://cdn.example.com/logo.png")).toEqual({
      mimeType: "image/png",
      sizeBytes: 7,
    });
  });

  test("gives a null type when content-type is missing", async () => {
    const storage = baseboxStorage({
      publicKey,
      fetch: respondWith({ "content-length": "12" }),
    });

    expect(await storage.stat("https://cdn.example.com/logo.png")).toEqual({
      mimeType: null,
      sizeBytes: 12,
    });
  });

  test("gives a null size when content-length is missing", async () => {
    const storage = baseboxStorage({
      publicKey,
      fetch: respondWith({ "content-type": "image/webp" }),
    });

    expect(await storage.stat("https://cdn.example.com/logo.png")).toEqual({
      mimeType: "image/webp",
      sizeBytes: null,
    });
  });

  test("gives a null size when content-length is not a number", async () => {
    const storage = baseboxStorage({
      publicKey,
      fetch: respondWith({ "content-type": "image/gif", "content-length": "twelve" }),
    });

    expect(await storage.stat("https://cdn.example.com/logo.png")).toEqual({
      mimeType: "image/gif",
      sizeBytes: null,
    });
  });

  test("gives null for a response that is not ok", async () => {
    const storage = baseboxStorage({
      publicKey,
      fetch: respondWith({ "content-type": "image/png", "content-length": "5" }, 404),
    });

    expect(await storage.stat("https://cdn.example.com/missing.png")).toBeNull();
  });

  test("gives null when the fetch rejects", async () => {
    const storage = baseboxStorage({
      publicKey,
      fetch: async () => {
        throw new Error("network down");
      },
    });

    expect(await storage.stat("https://cdn.example.com/logo.png")).toBeNull();
  });

  test("sends a GET to exactly the url it is given, and drops the body without reading it", async () => {
    let pulled = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulled += 1;
          controller.enqueue(new Uint8Array(1024));
        },
        cancel() {
          cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );
    const { fetch, calls } = recordingFetch(() => new Response(body, { headers: { "content-type": "image/png" } }));
    const storage = baseboxStorage({ publicKey, fetch });

    await storage.stat("https://cdn.example.com/folder/logo.png?version=2");

    expect(calls).toHaveLength(1);
    expect(calls[0]?.input).toBe("https://cdn.example.com/folder/logo.png?version=2");
    expect(calls[0]?.init?.method).toBe("GET");
    expect(cancelled).toBe(true);
    expect(pulled).toBe(0);
  });
});

describe("baseboxStorage stat refuses addresses that are not https", () => {
  test("gives null for http without fetching", async () => {
    const { fetch, calls } = recordingFetch(() => new Response(null));
    const storage = baseboxStorage({ publicKey, fetch });

    expect(await storage.stat("http://example.com/a.png")).toBeNull();
    expect(calls).toHaveLength(0);
  });

  test("gives null for file without fetching", async () => {
    const { fetch, calls } = recordingFetch(() => new Response(null));
    const storage = baseboxStorage({ publicKey, fetch });

    expect(await storage.stat("file:///etc/passwd")).toBeNull();
    expect(calls).toHaveLength(0);
  });

  test("gives null for ftp without fetching", async () => {
    const { fetch, calls } = recordingFetch(() => new Response(null));
    const storage = baseboxStorage({ publicKey, fetch });

    expect(await storage.stat("ftp://x/y")).toBeNull();
    expect(calls).toHaveLength(0);
  });

  test("gives null for a string that is not a url without fetching", async () => {
    const { fetch, calls } = recordingFetch(() => new Response(null));
    const storage = baseboxStorage({ publicKey, fetch });

    expect(await storage.stat("not a url")).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe("baseboxStorage against an unreachable Basebox", () => {
  const storage = baseboxStorage({ publicKey, baseUrl: "http://127.0.0.1:9" });

  test("requestUpload rejects with STORAGE_FAILED", async () => {
    await expect(storage.requestUpload(request)).rejects.toMatchObject({
      code: "STORAGE_FAILED",
    });
  });

  test("remove resolves false without throwing", async () => {
    expect(await storage.remove({ sessionId: "session-1", assetId: "asset-1" })).toBe(false);
  });
});

describe("MemoryStorage", () => {
  test("hands out a ticket with an id, an upload address and a public address", async () => {
    const storage = new MemoryStorage();

    const ticket = await storage.requestUpload(request);

    expect(ticket.assetId).toBeString();
    expect(ticket.publicUrl).toBe("https://cdn.test/asset-1/logo.png");
    expect(ticket.uploadUrl).toBe(`${ticket.publicUrl}?upload=1`);
  });

  test("gives two requests different asset ids", async () => {
    const storage = new MemoryStorage();

    const first = await storage.requestUpload(request);
    const second = await storage.requestUpload(request);

    expect(first.assetId).not.toBe(second.assetId);
  });

  test("records what each ticket was asked for", async () => {
    const storage = new MemoryStorage();

    const ticket = await storage.requestUpload(request);

    expect(storage.tickets).toEqual([{ ...ticket, ...request }]);
  });

  test("stats null before a file is put and what was put afterwards", async () => {
    const storage = new MemoryStorage();
    const ticket = await storage.requestUpload(request);

    expect(await storage.stat(ticket.publicUrl)).toBeNull();

    storage.put({ url: ticket.publicUrl, mimeType: "image/png", sizeBytes: 99 });

    expect(await storage.stat(ticket.publicUrl)).toEqual({
      mimeType: "image/png",
      sizeBytes: 99,
    });
  });

  test("fails requestUpload with the set failure and records nothing", async () => {
    const storage = new MemoryStorage();
    storage.failure = "the upload is not available";

    await expect(storage.requestUpload(request)).rejects.toMatchObject({
      code: "STORAGE_FAILED",
      message: "the upload is not available",
    });
    expect(storage.tickets).toEqual([]);
  });

  test("removes a ticket, records the id and forgets the file", async () => {
    const storage = new MemoryStorage();
    const ticket = await storage.requestUpload(request);
    storage.put({ url: ticket.publicUrl, mimeType: "image/png", sizeBytes: 10 });

    expect(await storage.remove({ sessionId: "session-1", assetId: ticket.assetId })).toBe(true);
    expect(storage.removed).toEqual([ticket.assetId]);
    expect(await storage.stat(ticket.publicUrl)).toBeNull();
  });

  test("refuses to remove an asset id it never handed out", async () => {
    const storage = new MemoryStorage();

    expect(await storage.remove({ sessionId: "session-1", assetId: "asset-unknown" })).toBe(false);
    expect(storage.removed).toEqual([]);
  });

  test("refuses removal for a session that is not the uploader's", async () => {
    const storage = new MemoryStorage();
    const ticket = await storage.requestUpload(request);
    storage.put({ url: ticket.publicUrl, mimeType: "image/png", sizeBytes: 10 });
    storage.refuses.add("session-2");

    expect(await storage.remove({ sessionId: "session-2", assetId: ticket.assetId })).toBe(false);
    expect(storage.removed).toEqual([]);
    expect(await storage.stat(ticket.publicUrl)).toEqual({
      mimeType: "image/png",
      sizeBytes: 10,
    });
  });
});
