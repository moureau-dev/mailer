/** A unix time in seconds as a short local date and time, such as `30 Nov 2026, 14:05`. */
export function formatTime(seconds: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(seconds * 1000));
}

const STEPS: readonly { unit: Intl.RelativeTimeFormatUnit; seconds: number }[] = [
  { unit: "year", seconds: 31_536_000 },
  { unit: "month", seconds: 2_592_000 },
  { unit: "day", seconds: 86_400 },
  { unit: "hour", seconds: 3_600 },
  { unit: "minute", seconds: 60 },
];

/** How long ago a unix time in seconds was, such as `3 hours ago`. Under a minute is `just now`. */
export function timeAgo({ seconds, now, locale = "en" }: { seconds: number; now: number; locale?: string }): string {
  const elapsed = Math.max(0, now - seconds);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "always" });
  for (const step of STEPS) {
    if (elapsed >= step.seconds) return format.format(-Math.floor(elapsed / step.seconds), step.unit);
  }
  return "just now";
}
