import { useState } from "react";
import { OAuthCancelledError, PopupBlockedError } from "@moureau/basebox";
import { signIn } from "../auth.ts";
import { Action, ErrorNote } from "../components";

/**
 * The sign-in screen at `/app/auth`: the name, one line of what this is, and one
 * action that opens Basebox's Google window. The window opens inside the click,
 * so nothing is awaited before `signIn`.
 */
export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function start() {
    setBusy(true);
    setError("");
    signIn()
      .then(() => onSignedIn())
      .catch((failure: unknown) => {
        if (failure instanceof OAuthCancelledError) return;
        setError(
          failure instanceof PopupBlockedError
            ? "The sign-in window was blocked. Allow pop-ups for this site and try again."
            : failure instanceof Error
              ? failure.message
              : "Sign-in failed.",
        );
      })
      .finally(() => setBusy(false));
  }

  return (
    <div className="flex min-h-dvh w-full flex-col bg-background">
      <header className="safe-top shrink-0 px-5 pt-2 md:px-8">
        <div className="mx-auto flex min-h-14 w-full max-w-6xl items-center">
          <a
            href="/"
            className="flex min-h-11 items-center font-sans text-[15px] font-semibold tracking-[-0.02em] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-brand"
          >
            mailer
          </a>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-6 px-5 py-6 md:px-8">
        <div className="flex max-w-[540px] flex-col gap-3">
          <p className="label-mono text-brand">Sign in</p>
          <h1 className="screen-title text-balance">Templates, keys and the send log.</h1>
          <p className="help-text">Sign in with the Google account this instance invited.</p>
        </div>
        {error && <ErrorNote message={error} className="max-w-[540px]" />}
      </div>

      <footer className="safe-bottom shrink-0 border-t border-[var(--rule)] px-5 pt-3 pb-3 md:px-8">
        <div className="mx-auto flex w-full max-w-6xl md:justify-end">
          <div className="w-full md:max-w-[320px]">
            <Action size="full" onClick={start} busy={busy}>
              Sign in with Google
            </Action>
          </div>
        </div>
      </footer>
    </div>
  );
}
