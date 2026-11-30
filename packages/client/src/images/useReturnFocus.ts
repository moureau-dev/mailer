import { useRef } from "react";

/**
 * Sends the focus back to where it was when a dialog closes. A dialog opened
 * from state rather than from a trigger of its own has nowhere to return the
 * focus to, and would drop it on the page.
 */
export function useReturnFocus(): {
  /** For the dialog's `onOpenAutoFocus`: remembers what had the focus. */
  remember: () => void;
  /** For the dialog's `onCloseAutoFocus`: focuses it again, when it is still on the page. */
  restore: (event: Event) => void;
} {
  const opener = useRef<HTMLElement | null>(null);
  return {
    remember: () => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    restore: (event) => {
      event.preventDefault();
      if (opener.current?.isConnected) opener.current.focus();
      opener.current = null;
    },
  };
}
