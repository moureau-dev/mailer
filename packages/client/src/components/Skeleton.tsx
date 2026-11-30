/** A block or a line standing in for content that is loading. Give it the size of what replaces it. */
export function Skeleton({
  variant = "block",
  className = "",
}: {
  variant?: "block" | "line";
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={`animate-pulse bg-surface-2 motion-reduce:animate-none ${variant === "line" ? "h-4 w-full" : "h-24 w-full"} ${className}`}
    />
  );
}

/** A screen's worth of placeholders, for a list that is on its way. */
export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-16" />
      ))}
    </div>
  );
}
