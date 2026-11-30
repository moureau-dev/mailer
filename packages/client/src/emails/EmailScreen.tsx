import type { ReactElement, ReactNode } from "react";
import { ArrowLeftIcon, CircleAlertIcon } from "lucide-react";
import { ApiError, api, unwrap, type Email } from "../api.ts";
import {
  Action,
  ActionLink,
  CopyButton,
  EmptyState,
  ErrorNote,
  Screen,
  Skeleton,
  StatusBadge,
  formatTime,
  useLoad,
} from "../components";
import { placePath, type Place } from "../shell";
import { senderLabel } from "./emails.ts";

type EmailLookup = { kind: "found"; email: Email } | { kind: "missing" };

/** One row of the send log: its addresses, who sent it, and what the relay answered. */
export function EmailScreen({ id, onNavigate }: { id: string; onNavigate: (place: Place) => void }): ReactElement {
  const lookup = useLoad<EmailLookup>({
    load: async () => {
      try {
        const { email } = await unwrap(api.emails({ id }).get());
        return { kind: "found", email };
      } catch (failure) {
        if (failure instanceof ApiError && failure.code === "EMAIL_NOT_FOUND") return { kind: "missing" };
        throw failure;
      }
    },
    key: id,
  });

  const email = lookup.data?.kind === "found" ? lookup.data.email : null;
  const missing = lookup.data?.kind === "missing";

  let body: ReactNode;
  if (lookup.error !== null) {
    body = (
      <EmptyState
        tone="error"
        icon={<CircleAlertIcon aria-hidden />}
        title="Email could not load"
        line={lookup.error}
        action={<Action onClick={lookup.reload}>Try again</Action>}
      />
    );
  } else if (missing) {
    body = (
      <EmptyState
        title="This email is not in the log"
        line="It may have been pruned."
        action={
          <ActionLink
            tone="secondary"
            href={placePath({ kind: "emails" })}
            onNavigate={() => onNavigate({ kind: "emails" })}
          >
            Back to emails
          </ActionLink>
        }
      />
    );
  } else if (email !== null) {
    body = <Details email={email} />;
  } else {
    body = <Skeleton className="h-80" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <a
        href={placePath({ kind: "emails" })}
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onNavigate({ kind: "emails" });
        }}
        className="inline-flex min-h-11 w-fit items-center gap-2 font-mono text-[11px] tracking-[0.1em] text-muted-foreground uppercase hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
      >
        <ArrowLeftIcon className="size-4" aria-hidden />
        Back to emails
      </a>
      <Screen
        eyebrow="Email"
        title={email?.subject ?? "Email"}
        actions={email === null ? undefined : <StatusBadge status={email.status} />}
      >
        {body}
      </Screen>
    </div>
  );
}

function Details({ email }: { email: Email }): ReactElement {
  const rows: { label: string; value: ReactNode }[] = [
    { label: "From", value: email.fromAddress },
    { label: "To", value: email.recipients.to.join(", ") },
  ];
  if (email.recipients.cc.length > 0) rows.push({ label: "Cc", value: email.recipients.cc.join(", ") });
  if (email.recipients.bcc.length > 0) rows.push({ label: "Bcc", value: email.recipients.bcc.join(", ") });
  rows.push({ label: "Template", value: <span className="code-mono">{email.templateSlug ?? "Raw content"}</span> });
  rows.push({ label: "Sent by", value: senderLabel(email) });
  rows.push({ label: "When", value: formatTime(email.createdAt) });
  if (email.messageId !== null) {
    rows.push({
      label: "Message id",
      value: (
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="code-mono break-all">{email.messageId}</span>
          <CopyButton text={email.messageId} />
        </span>
      ),
    });
  }
  rows.push({
    label: "Email id",
    value: (
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="code-mono break-all">{email.id}</span>
        <CopyButton text={email.id} />
      </span>
    ),
  });

  return (
    <>
      <dl className="grid gap-px border border-border bg-border md:grid-cols-[10rem_1fr]">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="label-mono bg-surface-1 px-4 py-3">{row.label}</dt>
            <dd className="bg-surface-1 px-4 py-3 text-sm text-foreground">{row.value}</dd>
          </div>
        ))}
      </dl>
      {email.status === "failed" && email.error !== null && (
        <div className="flex flex-col gap-2">
          <h2 className="label-mono">What the relay said</h2>
          <ErrorNote message={email.error} />
        </div>
      )}
      <p className="card-text">
        Sent means the relay accepted the message. Delivery to the inbox is not tracked.
      </p>
    </>
  );
}
