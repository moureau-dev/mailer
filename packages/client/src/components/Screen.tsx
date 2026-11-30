import type { ReactNode } from "react";

/** The head of every screen: a mono eyebrow, the title, a line of help, and the screen's actions. */
export function Screen({
  eyebrow,
  title,
  help,
  actions,
  children,
}: {
  eyebrow?: string;
  title: string;
  help?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          {eyebrow && <p className="label-mono text-brand">{eyebrow}</p>}
          <h1 className="screen-title text-balance">{title}</h1>
          {help && <p className="help-text max-w-2xl">{help}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}
