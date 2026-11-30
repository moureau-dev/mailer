import type { ReactNode } from "react";
import { ChevronRightIcon } from "lucide-react";

/**
 * The square, monospace action of the public pages: a flat accent block or a
 * 1 px outline, as a link. On hover a paper-coloured copy wipes across it.
 */
export function SquareAction({
  children,
  href,
  tone,
  arrow = tone === "accent",
  className = "",
}: {
  children: ReactNode;
  href: string;
  tone: "accent" | "outline";
  arrow?: boolean;
  className?: string;
}) {
  const face = (
    <>
      <span>{children}</span>
      {arrow && <ChevronRightIcon aria-hidden className="size-3.5 shrink-0" strokeWidth={2.25} />}
    </>
  );
  return (
    <a href={href} data-tone={tone} className={`landing-action ${className}`}>
      <span className="landing-action-face">{face}</span>
      <span aria-hidden className="landing-action-face landing-action-wipe">
        {face}
      </span>
    </a>
  );
}
