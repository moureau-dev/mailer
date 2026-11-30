import type { ReactNode } from "react";
import { AlertDialog } from "radix-ui";
import { Action } from "./Action.tsx";

/** Asks before something that cannot be undone. */
export function ConfirmDialog({
  open,
  title,
  line,
  confirmLabel,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  line: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  /** Shown under the line when the action failed. */
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && !busy && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 flex w-[calc(100vw-2.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 border border-border bg-surface-1 p-5">
          <AlertDialog.Title className="card-title">{title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="card-text">{line}</div>
          </AlertDialog.Description>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Action tone="secondary" onClick={onCancel} disabled={busy}>
              Cancel
            </Action>
            <Action tone="danger" onClick={onConfirm} busy={busy}>
              {confirmLabel}
            </Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
