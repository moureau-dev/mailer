import type { ReactNode } from "react";

/** The bar over a public page: the name on the left and an optional action on the right. */
export function PublicHeader({ action }: { action?: ReactNode }) {
  return (
    <header className="landing-enter safe-top absolute inset-x-0 top-0 z-10">
      <div className="landing-frame landing-bar">
        <a
          href="/"
          className="flex min-h-11 items-center justify-self-start font-sans text-[15px] font-semibold tracking-[-0.02em] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-brand"
        >
          mailer
        </a>
        {action ? <div className="flex items-center justify-self-end gap-3">{action}</div> : null}
      </div>
    </header>
  );
}
