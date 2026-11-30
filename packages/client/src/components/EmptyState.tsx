import type { ReactNode } from "react";

/** The one look of an empty or failed list: an optional icon and title, a line, and one action. */
export function EmptyState({
  line,
  title,
  icon,
  action,
  tone = "default",
}: {
  line: string;
  title?: string;
  icon?: ReactNode;
  action?: ReactNode;
  /** `error` colours the icon for a list that failed to load. */
  tone?: "default" | "error";
}) {
  return (
    <div className="flex flex-col items-center gap-3 border border-border bg-surface-1 px-5 py-10 text-center">
      {icon && (
        <span
          aria-hidden
          className={`mb-1 flex size-11 items-center justify-center bg-surface-2 [&_svg]:size-5 ${
            tone === "error" ? "text-destructive" : "text-muted-foreground"
          }`}
        >
          {icon}
        </span>
      )}
      {title && <p className="font-sans text-base font-semibold text-balance">{title}</p>}
      <p className="help-text max-w-sm text-balance">{line}</p>
      {action && <div className="mt-1 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
