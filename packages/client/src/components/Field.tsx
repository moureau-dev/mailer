import { useId, type ReactNode } from "react";

/** A labelled form control with its hint and its error, wired for a screen reader. */
export function Field({
  label,
  hint,
  error,
  verbatim = false,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  /** Shows the label as it is written, for a name whose letter case matters. */
  verbatim?: boolean;
  /** Receives the ids to put on the control. */
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : "", error ? errorId : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={verbatim ? "code-mono" : "label-mono"}>
        {label}
      </label>
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint && (
        <p id={hintId} className="card-text">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
