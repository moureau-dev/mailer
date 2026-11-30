import { PublicHeader } from "./PublicHeader.tsx";
import { SquareAction } from "./SquareAction.tsx";

/** Where "Log out" leads: the app signs the visitor out at once and returns to `/`. */
export const LOGOUT_PATH = "/app/auth/logout";

/** The page a signed-in account sees when it is not on the invite list. */
export function NotInvited() {
  return (
    <div className="flex min-h-dvh w-full flex-col bg-background text-foreground">
      <div className="relative">
        <PublicHeader />
        <div className="landing-frame landing-hero relative min-h-svh max-md:flex max-md:flex-col max-md:justify-end max-md:gap-6 max-md:pb-8">
          <div data-enter="1" className="landing-enter flex flex-col gap-4 md:col-start-1 md:row-start-1 md:self-end">
            <h1 className="landing-title">This account is not on the list.</h1>
          </div>
          <div data-enter="2" className="landing-enter md:col-start-1 md:row-start-2">
            <p className="landing-help text-pretty">
              The mailer is limited to invited accounts. Ask whoever runs this instance to add you.
            </p>
          </div>
          <div
            data-enter="3"
            className="landing-enter flex flex-col gap-3 md:col-start-2 md:row-start-2 md:min-w-[220px] md:self-start"
          >
            <SquareAction tone="accent" href={LOGOUT_PATH} className="w-full">
              Log out
            </SquareAction>
          </div>
        </div>
      </div>
    </div>
  );
}
