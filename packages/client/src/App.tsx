import { lazy, Suspense, useCallback, useEffect, useState, type ReactElement } from "react";
import { CircleAlertIcon } from "lucide-react";
import { ApiError, api, onAuthFailure, unwrap } from "./api.ts";
import { initAuth, signOut } from "./auth.ts";
import { Action, EmptyState, ListSkeleton, Skeleton } from "./components";
import { EmailScreen, EmailsScreen } from "./emails";
import { ImagesScreen } from "./images";
import { KeysScreen } from "./keys";
import { forgetSession, sessionId } from "./session.ts";
import { SettingsScreen } from "./settings";
import {
  isAuthPath,
  NOT_INVITED_PATH,
  parsePlace,
  rememberNext,
  Shell,
  takeNext,
  useRouter,
  type Place,
} from "./shell";
import { leaveQuestion } from "./shell/guard.ts";
import { SignIn } from "./signin";
import { TemplatesScreen } from "./templates";

// The editor brings CodeMirror with it, so it loads as its own chunk the first time a template is opened.
const TemplateEditor = lazy(() =>
  import("./templates/editor/index.ts").then((module) => ({ default: module.TemplateEditor })),
);

/** The signed-in person, as `/api/me` reports them. */
interface Me {
  id: string;
  email: string;
  name: string | null;
}

type Boot =
  | { state: "loading" }
  | { state: "signed-out" }
  | { state: "failed"; message: string }
  | { state: "ready"; user: Me };

function Booting(): ReactElement {
  return (
    <main aria-busy className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-3 px-5">
      <Skeleton className="h-24" />
      <Skeleton variant="line" />
      <Skeleton variant="line" className="w-2/3" />
    </main>
  );
}

/**
 * The dashboard. It learns how to sign in, finds out who is here, and then shows
 * the shell with the screen the address names. A session that ends at any point
 * brings the sign-in screen back, and an account off the list goes to its page.
 */
export function App(): ReactElement {
  const { place, navigate } = useRouter();
  const [boot, setBoot] = useState<Boot>({ state: "loading" });

  const start = useCallback(async (): Promise<void> => {
    setBoot({ state: "loading" });
    try {
      initAuth(await unwrap(api.auth.config.get()));
    } catch (failure) {
      setBoot({
        state: "failed",
        message: failure instanceof Error ? failure.message : "The dashboard could not start.",
      });
      return;
    }

    if (parsePlace(window.location.pathname).kind === "logout") {
      await signOut();
      window.location.replace("/");
      return;
    }

    if (sessionId() === null) {
      setBoot({ state: "signed-out" });
      return;
    }

    try {
      const { user } = await unwrap(api.me.get());
      setBoot({ state: "ready", user });
    } catch (failure) {
      // A session that is gone, or an account off the list, is handled where every request's is.
      if (failure instanceof ApiError && (failure.code === "UNAUTHORIZED" || failure.code === "NOT_INVITED")) return;
      setBoot({
        state: "failed",
        message: failure instanceof Error ? failure.message : "The dashboard could not start.",
      });
    }
  }, []);

  useEffect(() => {
    onAuthFailure((error) => {
      if (error.code === "NOT_INVITED") {
        window.location.replace(NOT_INVITED_PATH);
        return;
      }
      forgetSession();
      setBoot({ state: "signed-out" });
    });
    void start();
    return () => onAuthFailure(() => undefined);
  }, [start]);

  // Signed out anywhere but the sign-in screen: remember the address, then go there.
  useEffect(() => {
    if (boot.state !== "signed-out" || isAuthPath(window.location.pathname)) return;
    rememberNext(window.location.pathname + window.location.search);
    navigate({ kind: "auth" }, { replace: true });
  }, [boot.state, navigate]);

  // Signed in on the sign-in screen: go where the visitor was headed.
  useEffect(() => {
    if (boot.state !== "ready" || !isAuthPath(window.location.pathname)) return;
    navigate(parsePlace(takeNext()), { replace: true });
  }, [boot.state, navigate]);

  const go = useCallback(
    (next: Place, options?: { replace?: boolean }) => {
      const question = leaveQuestion();
      if (question !== null && !window.confirm(question)) return;
      navigate(next, options);
    },
    [navigate],
  );

  if (boot.state === "loading") return <Booting />;

  if (boot.state === "failed") {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5">
        <EmptyState
          tone="error"
          icon={<CircleAlertIcon aria-hidden />}
          title="The dashboard could not start"
          line={boot.message}
          action={
            <Action tone="secondary" onClick={() => void start()}>
              Try again
            </Action>
          }
        />
      </main>
    );
  }

  if (boot.state === "signed-out") return <SignIn onSignedIn={() => void start()} />;

  // Between signing in and leaving the sign-in address there is nothing to show yet.
  if (place.kind === "auth" || place.kind === "logout") return <Booting />;

  return (
    <Shell place={place} onNavigate={go} email={boot.user.email}>
      <Suspense fallback={<ListSkeleton rows={4} />}>
        {place.kind === "templates" && <TemplatesScreen onNavigate={go} />}
        {place.kind === "template-new" && (
          <TemplateEditor key="new" id={null} email={boot.user.email} onNavigate={go} />
        )}
        {place.kind === "template" && (
          <TemplateEditor key={place.id} id={place.id} email={boot.user.email} onNavigate={go} />
        )}
        {place.kind === "emails" && <EmailsScreen onNavigate={go} />}
        {place.kind === "email" && <EmailScreen key={place.id} id={place.id} onNavigate={go} />}
        {place.kind === "images" && <ImagesScreen onNavigate={go} />}
        {place.kind === "keys" && <KeysScreen />}
        {place.kind === "settings" && <SettingsScreen email={boot.user.email} />}
      </Suspense>
    </Shell>
  );
}
