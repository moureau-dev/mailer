import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { MailerError, type Rendered, type VariableValues } from "../../types";
import { withClassHint } from "./hints.ts";
import type { RenderRequest, WorkerMessage } from "./protocol.ts";

/** How long one render may take before its worker is cut off, in milliseconds. */
export const DEFAULT_RENDER_TIMEOUT_MS = 5_000;
/** How many distinct sources a worker compiles before it is replaced. */
export const DEFAULT_MAX_SOURCES = 200;
/** How long a fresh worker may take to load before it is given up on, in milliseconds. */
const WORKER_START_TIMEOUT_MS = 30_000;

/**
 * Where compiled templates are written. It sits inside the package so the
 * `react` and `react-email` imports of a template resolve.
 */
export const DEFAULT_CACHE_DIR = join(import.meta.dir, "..", "..", "..", ".cache", "templates");

/** Something that turns a template's source and its props into HTML and plain text. */
export interface Renderer {
  render({ source, props }: { source: string; props: VariableValues }): Promise<Rendered>;
  /** Stops the worker. Renders asked for afterwards are refused. */
  close(): void;
}

interface Pending {
  request: RenderRequest;
  source: string;
  resolve: (rendered: Rendered) => void;
  reject: (error: Error) => void;
}

/** A worker thread, and the moment it has loaded what it needs. */
interface Running {
  handle: Worker;
  ready: Promise<void>;
}

/** SHA-256 of a template source, in hex. It names the file the source is compiled from. */
export function sourceHash(source: string): string {
  return createHash("sha256").update(source).digest("hex");
}

/**
 * Renders templates in a worker thread. A template is code, so it runs apart
 * from the caller: a render that outlasts the timeout ends with its worker
 * terminated and a fresh one started for the next. Renders run one at a time,
 * so a template that hangs costs nobody else their render.
 *
 * A worker that failed while rendering is replaced too. What a template imports
 * keeps state between renders, and a failure can leave it broken: one bad
 * Tailwind class made every later Tailwind render fail, for every template.
 *
 * A fresh worker takes seconds to load on a small machine. With `standby`, the
 * first one starts with the renderer and a second waits loaded, so a
 * replacement costs the next render nothing.
 */
export class WorkerRenderer implements Renderer {
  private readonly timeoutMs: number;
  private readonly maxSources: number;
  private readonly cacheDir: string;
  private readonly standby: boolean;
  private worker: Running | null = null;
  private spare: Running | null = null;
  private readonly seen = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();
  private current: Pending | null = null;
  private nextId = 1;
  private spawned = 0;
  private closed = false;

  constructor({
    timeoutMs = DEFAULT_RENDER_TIMEOUT_MS,
    maxSources = DEFAULT_MAX_SOURCES,
    cacheDir = DEFAULT_CACHE_DIR,
    standby = false,
  }: {
    timeoutMs?: number;
    maxSources?: number;
    /** Must be somewhere `react` and `react-email` resolve from. */
    cacheDir?: string;
    /** Starts a worker at once and keeps a second one loaded. For a server; a script renders once and leaves. */
    standby?: boolean;
  } = {}) {
    if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) throw new RangeError("timeoutMs must be a positive integer");
    if (!Number.isInteger(maxSources) || maxSources <= 0) throw new RangeError("maxSources must be a positive integer");
    this.timeoutMs = timeoutMs;
    this.maxSources = maxSources;
    this.cacheDir = cacheDir;
    this.standby = standby;
    if (standby) this.ensureWorker();
  }

  /** How many workers this renderer has started so far. */
  get generation(): number {
    return this.spawned;
  }

  render({ source, props }: { source: string; props: VariableValues }): Promise<Rendered> {
    if (this.closed) return Promise.reject(new Error("the renderer is closed"));
    const run = this.queue.then(() => this.renderNow({ source, props }));
    // The queue carries on whatever one render did.
    this.queue = run.catch(() => undefined);
    return run;
  }

  close(): void {
    this.closed = true;
    this.stopWorker();
    void this.spare?.handle.terminate();
    this.spare = null;
  }

  /** Writes the source where the worker can import it, once per distinct source. */
  private fileFor(source: string): { file: string; hash: string } {
    const hash = sourceHash(source);
    const file = join(this.cacheDir, `${hash}.tsx`);
    if (!existsSync(file)) {
      mkdirSync(this.cacheDir, { recursive: true });
      // Written whole, then moved into place, so the worker never imports half a file.
      const partial = `${file}.${process.pid}.${this.nextId}.partial`;
      writeFileSync(partial, source);
      renameSync(partial, file);
    }
    return { file, hash };
  }

  private async renderNow({ source, props }: { source: string; props: VariableValues }): Promise<Rendered> {
    if (this.closed) throw new Error("the renderer is closed");
    const { file, hash } = this.fileFor(source);
    // A worker keeps every module it imported, so it is replaced once it holds enough.
    if (!this.seen.has(hash) && this.seen.size >= this.maxSources) this.stopWorker();
    this.seen.add(hash);

    // Starting a worker is not the template's time: the clock starts once it is ready.
    const worker = this.ensureWorker();
    await worker.ready;
    const request: RenderRequest = { id: this.nextId++, file, props };
    const { promise, resolve, reject } = Promise.withResolvers<Rendered>();
    const timer = setTimeout(() => {
      this.current = null;
      this.replaceWorker();
      reject(
        new MailerError({
          code: "RENDER_TIMEOUT",
          message: `the template did not finish rendering in ${this.timeoutMs} ms`,
          details: { timeoutMs: this.timeoutMs },
        }),
      );
    }, this.timeoutMs);
    this.current = {
      request,
      source,
      resolve: (rendered) => {
        clearTimeout(timer);
        resolve(rendered);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    };
    worker.handle.postMessage(request);
    return promise;
  }

  /** The worker renders go to. A loaded spare takes the place of one that was stopped. */
  private ensureWorker(): Running {
    if (this.worker) return this.worker;
    const worker = this.spare ?? this.startWorker();
    this.spare = null;
    this.worker = worker;
    // One at a time: the spare starts loading once this one has, not alongside it.
    if (this.standby) void worker.ready.then(() => this.ensureSpare(), () => undefined);
    return worker;
  }

  private ensureSpare(): void {
    if (this.closed || this.spare) return;
    this.spare = this.startWorker();
  }

  private startWorker(): Running {
    const handle = new Worker(new URL("./worker.ts", import.meta.url));
    this.spawned += 1;
    const { promise: ready, resolve: becameReady, reject: failedToStart } = Promise.withResolvers<void>();
    // A render that never asks for this worker again must not be an unhandled rejection.
    ready.catch(() => undefined);
    /** Lets go of this worker, whichever of the two places it holds. */
    const discard = () => {
      if (this.worker?.handle === handle) {
        this.stopWorker();
      } else if (this.spare?.handle === handle) {
        void handle.terminate();
        this.spare = null;
      }
    };
    const startTimer = setTimeout(() => {
      discard();
      failedToStart(new Error(`the render worker did not start in ${WORKER_START_TIMEOUT_MS} ms`));
    }, WORKER_START_TIMEOUT_MS);
    // A timer must not keep a script alive for a worker nobody is waiting on.
    startTimer.unref();
    handle.on("message", (message: WorkerMessage) => {
      if ("ready" in message) {
        clearTimeout(startTimer);
        becameReady();
        return;
      }
      const pending = this.current;
      if (this.worker?.handle !== handle || !pending || pending.request.id !== message.id) return;
      this.current = null;
      if (message.ok) {
        pending.resolve({ html: message.html, text: message.text });
        return;
      }
      // A module that would not load rendered nothing. One that failed while rendering may have left
      // what it imports broken, so the worker goes with it.
      if (message.stage === "load") {
        pending.reject(this.failure(message.message));
        return;
      }
      this.replaceWorker();
      pending.reject(this.failure(withClassHint({ message: message.message, source: pending.source })));
    });
    handle.on("error", (failure: Error) => {
      clearTimeout(startTimer);
      const error = this.failure(failure.message || "the render worker failed");
      const pending = this.worker?.handle === handle ? this.current : null;
      if (pending) this.current = null;
      discard();
      failedToStart(error);
      pending?.reject(error);
    });
    // The worker must not keep a script or a test run alive on its own.
    handle.unref();
    return { handle, ready };
  }

  private stopWorker(): void {
    void this.worker?.handle.terminate();
    this.worker = null;
    this.seen.clear();
  }

  /**
   * Stops the worker a template broke or hung. With a standby the next one
   * takes over at once, so its own spare starts loading now and not at the
   * next render.
   */
  private replaceWorker(): void {
    this.stopWorker();
    if (this.standby && !this.closed) this.ensureWorker();
  }

  /** A refusal for a template that could not be compiled or rendered, without our paths in it. */
  private failure(message: string): MailerError {
    return new MailerError({
      code: "RENDER_FAILED",
      message: message.replaceAll(this.cacheDir, "").replace(/[\\/]?[0-9a-f]{64}\.tsx/g, "template.tsx"),
    });
  }
}

/** A renderer over a worker thread, with the defaults. */
export function createRenderer(options: ConstructorParameters<typeof WorkerRenderer>[0] = {}): WorkerRenderer {
  return new WorkerRenderer(options);
}
