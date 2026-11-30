import type { ReactNode } from "react";
import { LoaderCircleIcon } from "lucide-react";

interface ActionProps {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  /** Shows a spinner in place of the label and ignores clicks. */
  busy?: boolean;
  type?: "button" | "submit";
  /** `inline` sizes the button to its label; `full` fills its row. */
  size?: "inline" | "full";
  tone?: "primary" | "secondary" | "danger";
  className?: string;
}

const TONES = {
  primary: "action",
  secondary: "action-secondary",
  danger: "action-secondary action-danger",
} as const;

/** The one button of the dashboard, in its three tones. */
export function Action({
  children,
  onClick,
  disabled = false,
  busy = false,
  type = "button",
  size = "inline",
  tone = "primary",
  className = "",
}: ActionProps) {
  return (
    <button
      type={type}
      onClick={busy ? undefined : onClick}
      disabled={disabled}
      aria-busy={busy}
      aria-disabled={disabled || busy}
      className={`${TONES[tone]} ${size === "inline" ? "action-inline" : ""} ${className}`}
    >
      <span className={`inline-flex items-center justify-center gap-2 ${busy ? "invisible" : ""}`}>{children}</span>
      {busy && (
        <span className="absolute inset-0 flex items-center justify-center">
          <LoaderCircleIcon className="size-4 animate-spin" aria-hidden />
          <span className="sr-only">Working</span>
        </span>
      )}
    </button>
  );
}

/** A link that looks like an `Action`, for navigation that should open in a new tab too. */
export function ActionLink({
  children,
  href,
  onNavigate,
  tone = "primary",
  size = "inline",
  className = "",
}: {
  children: ReactNode;
  href: string;
  /** Called for a plain click, which is then kept from loading the page. */
  onNavigate?: () => void;
  tone?: "primary" | "secondary";
  size?: "inline" | "full";
  className?: string;
}) {
  return (
    <a
      href={href}
      onClick={(event) => {
        if (!onNavigate || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onNavigate();
      }}
      className={`${TONES[tone]} ${size === "inline" ? "action-inline" : ""} ${className}`}
    >
      {children}
    </a>
  );
}
