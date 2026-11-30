import type { MouseEvent, ReactElement, ReactNode } from "react";
import { MotionConfig } from "motion/react";
import * as m from "motion/react-m";
import { Images, KeyRound, LayoutTemplate, Mail, Settings, type LucideIcon } from "lucide-react";
import { placePath, TABS, tabOf, tabPlace, type Place, type Tab } from "./places.ts";

const LABELS: Record<Tab, string> = {
  templates: "Templates",
  emails: "Emails",
  images: "Images",
  keys: "API keys",
  settings: "Settings",
};

const ICONS: Record<Tab, LucideIcon> = {
  templates: LayoutTemplate,
  emails: Mail,
  images: Images,
  keys: KeyRound,
  settings: Settings,
};

const SELECT_SPRING = { type: "spring", stiffness: 500, damping: 42 } as const;

/** The dashboard frame: side navigation on wide screens, a bottom bar on phones. */
export function Shell({
  place,
  onNavigate,
  email,
  children,
}: {
  place: Place;
  onNavigate: (place: Place) => void;
  /** The signed-in person's email, shown in the navigation. */
  email: string;
  children: ReactNode;
}): ReactElement {
  const current = tabOf(place);

  function follow(event: MouseEvent<HTMLAnchorElement>, tab: Tab) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    onNavigate(tabPlace(tab));
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-dvh bg-background">
        <nav
          aria-label="Primary"
          className="fixed inset-x-0 bottom-0 z-40 flex h-[calc(56px+env(safe-area-inset-bottom))] border-t border-[var(--rule)] bg-background pb-[env(safe-area-inset-bottom)] print:hidden md:inset-y-0 md:right-auto md:h-auto md:w-56 md:flex-col md:border-t-0 md:border-r md:pb-0"
        >
          <div className="hidden items-center px-5 pt-6 pb-5 font-sans text-[15px] font-semibold tracking-[-0.02em] md:flex">
            mailer
          </div>
          <div className="flex flex-1 md:flex-col md:gap-1 md:px-3">
            {TABS.map((tab) => {
              const active = tab === current;
              const Icon = ICONS[tab];
              return (
                <m.a
                  key={tab}
                  href={placePath(tabPlace(tab))}
                  whileTap={{ scale: 0.97 }}
                  aria-current={active ? "page" : undefined}
                  onClick={(event) => follow(event, tab)}
                  className={`relative flex min-h-11 flex-1 flex-col items-center justify-center gap-1 px-1 font-mono text-[11px] tracking-[0.1em] uppercase transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:flex-none md:flex-row md:justify-start md:gap-3 md:px-3 md:py-3 md:text-xs ${
                    active ? "text-brand" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {active && (
                    <m.span
                      layoutId="shell-tab-highlight"
                      className="absolute inset-x-4 inset-y-1 bg-brand-muted md:inset-x-0"
                      transition={SELECT_SPRING}
                    />
                  )}
                  <Icon className="relative size-5" aria-hidden />
                  <span className="relative">{LABELS[tab]}</span>
                </m.a>
              );
            })}
          </div>
          <div
            title={email}
            className="hidden truncate px-5 pt-2 pb-5 font-mono text-[11px] tracking-[0.06em] text-muted-foreground md:block"
          >
            {email}
          </div>
        </nav>

        <main className="min-h-dvh pb-[calc(56px+env(safe-area-inset-bottom))] md:pb-0 md:pl-56">
          <div className="mx-auto w-full max-w-6xl px-5 py-6 md:px-8">{children}</div>
        </main>
      </div>
    </MotionConfig>
  );
}
