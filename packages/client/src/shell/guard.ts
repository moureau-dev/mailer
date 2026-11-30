/**
 * A screen with unsaved work says so here, and the app asks before it leaves
 * that screen. One screen is on show at a time, so there is one guard.
 */

let question: (() => string | null) | null = null;

/** Sets what to ask before leaving the current screen, or clears it with null. */
export function setLeaveGuard(next: (() => string | null) | null): void {
  question = next;
}

/** What to ask before leaving, or null when nothing would be lost. */
export function leaveQuestion(): string | null {
  return question ? question() : null;
}
