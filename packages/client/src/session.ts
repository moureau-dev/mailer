import { LocalStorageSessionStore } from "@moureau/basebox";

/** Where the Basebox SDK keeps the session id. The same store signs in, signs out and authorises requests. */
export const sessionStore = new LocalStorageSessionStore();

/** The stored session id, or null when nobody is signed in or storage is unavailable. */
export function sessionId(): string | null {
  try {
    return sessionStore.get();
  } catch {
    return null;
  }
}

/** Forgets the stored session id. */
export function forgetSession(): void {
  try {
    sessionStore.clear();
  } catch {
    // Storage can be unavailable; there is nothing to forget then.
  }
}
