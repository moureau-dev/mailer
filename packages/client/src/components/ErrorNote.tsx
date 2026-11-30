import { CircleAlertIcon } from "lucide-react";

/** One line saying what went wrong, read out by a screen reader when it appears. */
export function ErrorNote({ message, className = "" }: { message: string; className?: string }) {
  return (
    <p role="alert" className={`flex items-start gap-2 text-sm text-destructive ${className}`}>
      <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{message}</span>
    </p>
  );
}
