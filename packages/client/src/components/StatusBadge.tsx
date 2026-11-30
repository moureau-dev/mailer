/** Whether a send reached the relay. */
export function StatusBadge({ status }: { status: "sent" | "failed" }) {
  return (
    <span
      className={`badge-mono border ${
        status === "sent" ? "border-success/40 text-success" : "border-destructive/40 text-destructive"
      }`}
    >
      {status}
    </span>
  );
}
