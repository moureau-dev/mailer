import { Basebox } from "@moureau/basebox";
import { api, unwrap } from "./api.ts";
import { forgetSession, sessionStore } from "./session.ts";

/** What the browser needs from the server before it can sign in. */
export interface AuthConfig {
  publicKey: string;
  baseUrl: string | null;
}

let basebox: Basebox | null = null;

/** Builds the SDK once the server has told the browser the public key. */
export function initAuth(config: AuthConfig): void {
  basebox = new Basebox({
    publicKey: config.publicKey,
    ...(config.baseUrl ? { baseUrl: config.baseUrl } : {}),
    sessionStore,
  });
}

/**
 * Opens the Google sign-in window. The SDK opens it synchronously, so this must
 * be called directly from the click handler with nothing awaited first.
 */
export async function signIn(): Promise<void> {
  if (!basebox) throw new Error("sign-in is not configured");
  await basebox.public().auth.oauth2.initiate("google");
}

/**
 * Signs out: the server forgets its cached copy of the session first, since it
 * needs the session id to find it, then Basebox ends the session, then the
 * browser forgets the id. Each step is tried even when the one before failed.
 */
export async function signOut(): Promise<void> {
  await unwrap(api.auth.logout.post()).catch(() => undefined);
  try {
    await basebox?.client().auth.logout();
  } catch {
    // The session was already gone at Basebox, or there was none stored.
  }
  forgetSession();
}
