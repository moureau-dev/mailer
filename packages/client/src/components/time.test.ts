import { describe, expect, test } from "bun:test";
import { formatTime, timeAgo } from "./time.ts";

describe("timeAgo", () => {
  const now = 1_800_000_000;
  const ago = (seconds: number) => timeAgo({ seconds: now - seconds, now });

  test("under a minute is just now", () => {
    expect(ago(0)).toBe("just now");
    expect(ago(59)).toBe("just now");
  });

  test("counts whole minutes, hours and days", () => {
    expect(ago(60)).toBe("1 minute ago");
    expect(ago(119)).toBe("1 minute ago");
    expect(ago(3_600)).toBe("1 hour ago");
    expect(ago(3 * 3_600 + 59)).toBe("3 hours ago");
    expect(ago(2 * 86_400)).toBe("2 days ago");
  });

  test("counts months and years", () => {
    expect(ago(45 * 86_400)).toBe("1 month ago");
    expect(ago(800 * 86_400)).toBe("2 years ago");
  });

  test("a time in the future is just now, never a negative age", () => {
    expect(timeAgo({ seconds: now + 500, now })).toBe("just now");
  });
});

describe("formatTime", () => {
  test("reads the time as seconds, not milliseconds", () => {
    const text = formatTime(1_800_000_000, "en-GB");
    expect(text).toContain("2027");
    expect(text).toMatch(/Jan/);
  });
});
