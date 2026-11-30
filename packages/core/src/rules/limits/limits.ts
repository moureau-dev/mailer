import { MailerError } from "../../types";

/** What the limiter decided about one attempt. */
export interface LimitDecision {
  allowed: boolean;
  /** Attempts left in the current window after this one. */
  remaining: number;
  /** Whole seconds until the window reopens. 0 when allowed. */
  retryAfterSeconds: number;
}

/** One key's current window: when it opened and how many attempts it holds. */
interface Window {
  openedAt: number;
  used: number;
}

/** A fixed-window counter per key, held in memory. */
export class RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly windows = new Map<string, Window>();

  constructor({
    limit,
    windowSeconds = 60,
    now = Date.now,
  }: {
    /** Attempts allowed per window. */
    limit: number;
    /** Length of a window. Defaults to 60. */
    windowSeconds?: number;
    /** The clock, in milliseconds. Defaults to Date.now. */
    now?: () => number;
  }) {
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new RangeError("limit must be a positive integer");
    }
    if (!Number.isInteger(windowSeconds) || windowSeconds <= 0) {
      throw new RangeError("windowSeconds must be a positive integer");
    }
    this.limit = limit;
    this.windowMs = windowSeconds * 1000;
    this.now = now;
  }

  /** Counts one attempt for this key and says whether it may go ahead. */
  take(key: string): LimitDecision {
    const time = this.now();
    this.dropFinished(time);

    let window = this.windows.get(key);
    if (window === undefined) {
      window = { openedAt: time, used: 0 };
      this.windows.set(key, window);
    }

    if (window.used >= this.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((window.openedAt + this.windowMs - time) / 1000)),
      };
    }

    window.used += 1;
    return { allowed: true, remaining: this.limit - window.used, retryAfterSeconds: 0 };
  }

  /** Refuses with RATE_LIMITED when the key has no attempts left; otherwise counts one. */
  assert(key: string): void {
    const decision = this.take(key);
    if (!decision.allowed) {
      throw new MailerError({
        code: "RATE_LIMITED",
        message: `rate limit of ${this.limit} sends reached`,
        details: { retryAfterSeconds: decision.retryAfterSeconds, limit: this.limit },
      });
    }
  }

  /** How many keys currently have an open window. */
  get size(): number {
    this.dropFinished(this.now());
    return this.windows.size;
  }

  /** Removes every window that has ended by this time. */
  private dropFinished(time: number): void {
    for (const [key, window] of this.windows) {
      if (time >= window.openedAt + this.windowMs) this.windows.delete(key);
    }
  }
}
