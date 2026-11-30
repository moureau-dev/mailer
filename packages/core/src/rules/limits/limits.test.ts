import { describe, expect, test } from "bun:test";
import { isMailerError } from "../../types";
import { RateLimiter } from "./limits.ts";

function fakeLimiter({ limit = 3, windowSeconds }: { limit?: number; windowSeconds?: number } = {}) {
  let time = 0;
  const limiter = new RateLimiter({ limit, windowSeconds, now: () => time });
  return {
    limiter,
    at: (milliseconds: number) => {
      time = milliseconds;
    },
  };
}

describe("rate limit", () => {
  test("allows the first limit attempts and counts the remaining down to zero", () => {
    const { limiter } = fakeLimiter();

    expect(limiter.take("key")).toEqual({ allowed: true, remaining: 2, retryAfterSeconds: 0 });
    expect(limiter.take("key")).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
    expect(limiter.take("key")).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });
  });

  test("refuses the attempt after the limit with no attempts left", () => {
    const { limiter } = fakeLimiter();
    limiter.take("key");
    limiter.take("key");
    limiter.take("key");

    expect(limiter.take("key")).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 60 });
  });

  test("rounds retryAfterSeconds up to a whole second", () => {
    const late = fakeLimiter();
    late.limiter.take("key");
    late.limiter.take("key");
    late.limiter.take("key");
    late.at(59_500);
    expect(late.limiter.take("key").retryAfterSeconds).toBe(1);

    const early = fakeLimiter();
    early.limiter.take("key");
    early.limiter.take("key");
    early.limiter.take("key");
    early.at(1_000);
    expect(early.limiter.take("key").retryAfterSeconds).toBe(59);
  });

  test("a refused attempt does not extend the window", () => {
    const { limiter, at } = fakeLimiter();
    limiter.take("key");
    limiter.take("key");
    limiter.take("key");
    at(59_999);
    expect(limiter.take("key").allowed).toBe(false);
    expect(limiter.take("key").allowed).toBe(false);

    at(60_000);
    expect(limiter.take("key")).toEqual({ allowed: true, remaining: 2, retryAfterSeconds: 0 });
  });

  test("refuses one millisecond before the window ends", () => {
    const { limiter, at } = fakeLimiter();
    limiter.take("key");
    limiter.take("key");
    limiter.take("key");
    at(59_999);

    expect(limiter.take("key").allowed).toBe(false);
  });

  test("two keys do not share a window", () => {
    const { limiter } = fakeLimiter();
    limiter.take("first");
    limiter.take("first");
    limiter.take("first");

    expect(limiter.take("first").allowed).toBe(false);
    expect(limiter.take("second")).toEqual({ allowed: true, remaining: 2, retryAfterSeconds: 0 });
  });

  test("honours a custom window length", () => {
    const { limiter, at } = fakeLimiter({ limit: 2, windowSeconds: 5 });
    limiter.take("key");
    limiter.take("key");
    at(4_999);
    expect(limiter.take("key")).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 1 });

    at(5_000);
    expect(limiter.take("key")).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
  });

  test("assert allows attempts that remain and throws when they run out", () => {
    const { limiter } = fakeLimiter();

    expect(() => limiter.assert("key")).not.toThrow();
    expect(() => limiter.assert("key")).not.toThrow();
    expect(() => limiter.assert("key")).not.toThrow();
    expect(limiter.take("key").allowed).toBe(false);

    let thrown: unknown;
    try {
      limiter.assert("key");
    } catch (error) {
      thrown = error;
    }
    expect(isMailerError(thrown, "RATE_LIMITED")).toBe(true);
    if (isMailerError(thrown)) {
      expect(thrown.details).toEqual({ retryAfterSeconds: 60, limit: 3 });
    }
  });

  test("size counts open windows and drops a finished one on the next take", () => {
    const { limiter, at } = fakeLimiter({ limit: 10 });
    limiter.take("first");
    expect(limiter.size).toBe(1);

    at(30_000);
    limiter.take("second");
    expect(limiter.size).toBe(2);

    at(60_000);
    limiter.take("second");
    expect(limiter.size).toBe(1);
  });

  test("refuses a limit of zero", () => {
    expect(() => new RateLimiter({ limit: 0 })).toThrow(RangeError);
  });

  test("refuses a fractional limit", () => {
    expect(() => new RateLimiter({ limit: 1.5 })).toThrow(RangeError);
  });

  test("refuses a window of zero seconds", () => {
    expect(() => new RateLimiter({ limit: 1, windowSeconds: 0 })).toThrow(RangeError);
  });
});
