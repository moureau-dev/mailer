import { useState, type ReactElement, type ReactNode } from "react";
import { CircleAlertIcon, MailIcon } from "lucide-react";
import { api, unwrap } from "../api.ts";
import {
  Action,
  EmptyState,
  Field,
  ListSkeleton,
  Screen,
  StatusBadge,
  formatTime,
  timeAgo,
  useLoad,
} from "../components";
import { placePath, type Place } from "../shell";
import {
  NO_FILTERS,
  PAGE_SIZE,
  hasFilters,
  pageCount,
  queryKey,
  rangeLabel,
  recipientSummary,
  senderLabel,
  toQuery,
  type EmailFilters,
} from "./emails.ts";

/** Every email this instance sent, one page at a time, with status and template filters. */
export function EmailsScreen({ onNavigate }: { onNavigate: (place: Place) => void }): ReactElement {
  const [filters, setFilters] = useState<EmailFilters>(NO_FILTERS);
  const templates = useLoad({
    load: async () => (await unwrap(api.templates.get())).templates,
  });
  const emails = useLoad({
    load: () => unwrap(api.emails.get({ query: toQuery(filters) })),
    key: queryKey(filters),
  });

  const page = emails.data;
  const availableTemplates = templates.data;
  const now = Math.floor(Date.now() / 1000);
  const pages = page === null ? 1 : pageCount({ total: page.total, pageSize: page.pageSize });

  function changeStatus(value: string) {
    setFilters((current) => ({
      ...current,
      page: 1,
      status: value === "sent" || value === "failed" ? value : "",
    }));
  }

  function changeTemplate(value: string) {
    setFilters((current) => ({ ...current, page: 1, template: value }));
  }

  function goToPage(next: number) {
    setFilters((current) => ({ ...current, page: Math.min(Math.max(1, next), pages) }));
  }

  function clearFilters() {
    setFilters({ ...NO_FILTERS });
  }

  let body: ReactNode;
  if (page === null && emails.loading) {
    body = <ListSkeleton rows={6} />;
  } else if (emails.error !== null) {
    body = (
      <EmptyState
        tone="error"
        icon={<CircleAlertIcon aria-hidden />}
        title="Emails could not load"
        line={emails.error}
        action={<Action onClick={emails.reload}>Try again</Action>}
      />
    );
  } else if (page === null) {
    body = <ListSkeleton rows={6} />;
  } else if (page.items.length === 0) {
    body = hasFilters(filters) ? (
      <EmptyState
        line="No emails match these filters."
        action={
          <Action tone="secondary" onClick={clearFilters}>
            Clear filters
          </Action>
        }
      />
    ) : (
      <EmptyState
        icon={<MailIcon aria-hidden />}
        title="No emails yet"
        line="Emails this instance sends appear here."
      />
    );
  } else {
    body = (
      <div className={`flex flex-col gap-3 ${emails.loading ? "opacity-60" : ""}`} aria-busy={emails.loading}>
        <div className="row-list">
          {page.items.map((email) => (
            <a
              key={email.id}
              href={placePath({ kind: "email", id: email.id })}
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                onNavigate({ kind: "email", id: email.id });
              }}
              className="row flex-col items-start gap-1 md:flex-row md:items-center md:gap-4"
            >
              <div className="flex w-full min-w-0 items-center gap-3 md:flex-1">
                <StatusBadge status={email.status} />
                <span className="card-title min-w-0 truncate">{email.subject}</span>
              </div>
              <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 md:w-auto md:flex-nowrap">
                <span className="min-w-0 truncate text-sm text-muted-foreground">{recipientSummary(email)}</span>
                <span className="code-mono">{email.templateSlug ?? "Raw content"}</span>
                <span className="shrink-0 text-sm text-muted-foreground">{senderLabel(email)}</span>
                <time
                  dateTime={new Date(email.createdAt * 1000).toISOString()}
                  title={formatTime(email.createdAt)}
                  className="shrink-0 text-sm text-muted-foreground"
                >
                  {timeAgo({ seconds: email.createdAt, now })}
                </time>
              </div>
            </a>
          ))}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="card-text">
            {rangeLabel({ page: page.page, pageSize: page.pageSize, total: page.total })}
          </p>
          <div className="flex gap-2">
            <Action
              tone="secondary"
              size="inline"
              disabled={emails.loading || page.page <= 1}
              onClick={() => goToPage(page.page - 1)}
            >
              Previous
            </Action>
            <Action
              tone="secondary"
              size="inline"
              disabled={emails.loading || page.page >= pages}
              onClick={() => goToPage(page.page + 1)}
            >
              Next
            </Action>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Screen title="Emails" help="Everything this instance handed to the relay. Message bodies are not kept.">
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap">
        <div className="sm:w-56">
          <Field label="Status">
            {({ id, describedBy }) => (
              <select
                id={id}
                aria-describedby={describedBy}
                className="field-select w-full"
                value={filters.status}
                onChange={(event) => changeStatus(event.target.value)}
              >
                <option value="">All statuses</option>
                <option value="sent">Sent</option>
                <option value="failed">Failed</option>
              </select>
            )}
          </Field>
        </div>
        {availableTemplates !== null && (
          <div className="sm:w-64">
            <Field label="Template">
              {({ id, describedBy }) => (
                <select
                  id={id}
                  aria-describedby={describedBy}
                  className="field-select w-full"
                  value={filters.template}
                  onChange={(event) => changeTemplate(event.target.value)}
                >
                  <option value="">All templates</option>
                  {availableTemplates.map((template) => (
                    <option key={template.id} value={template.slug}>
                      {template.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
        )}
      </div>
      {body}
    </Screen>
  );
}
