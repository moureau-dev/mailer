import { useState, type MouseEvent, type ReactElement } from "react";
import { CircleAlertIcon } from "lucide-react";
import { api, unwrap } from "../api.ts";
import {
  Action,
  ActionLink,
  EmptyState,
  Field,
  ListSkeleton,
  Screen,
  formatTime,
  timeAgo,
  useLoad,
} from "../components/index.ts";
import { placePath, type Place } from "../shell/places.ts";
import { filterTemplates, variableCount } from "./list.ts";

/** Every template, the search over them, and the way to a new one. */
export function TemplatesScreen({ onNavigate }: { onNavigate: (place: Place) => void }): ReactElement {
  const [query, setQuery] = useState("");
  const { data, error, loading, reload } = useLoad({
    load: async () => {
      const { templates } = await unwrap(api.templates.get());
      return templates;
    },
  });
  const templates = data ?? [];
  const shown = filterTemplates({ templates, query });
  const now = Math.floor(Date.now() / 1000);

  function openTemplate(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate({ kind: "template", id });
  }

  const newTemplate = (
    <ActionLink href={placePath({ kind: "template-new" })} onNavigate={() => onNavigate({ kind: "template-new" })}>
      New template
    </ActionLink>
  );

  return (
    <Screen
      title="Templates"
      help="Write an email once with React Email, declare its variables, and send it by its slug."
      actions={newTemplate}
    >
      {error ? (
        <EmptyState
          tone="error"
          icon={<CircleAlertIcon />}
          title="Could not load templates"
          line={error}
          action={
            <Action tone="secondary" onClick={reload}>
              Try again
            </Action>
          }
        />
      ) : loading && !data ? (
        <ListSkeleton rows={4} />
      ) : templates.length === 0 ? (
        <EmptyState
          title="No templates yet"
          line="Write your first template and send it by its slug."
          action={newTemplate}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {templates.length > 5 && (
            <Field label="Search templates">
              {({ id }) => (
                <input
                  id={id}
                  type="search"
                  className="field-input"
                  placeholder="Name, slug or subject"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              )}
            </Field>
          )}

          {shown.length === 0 ? (
            <p className="help-text">No templates match “{query.trim()}”.</p>
          ) : (
            <div className="row-list">
              {shown.map((template) => (
                <a
                  key={template.id}
                  href={placePath({ kind: "template", id: template.id })}
                  onClick={(event) => openTemplate(event, template.id)}
                  className="row flex-col items-start gap-2 md:flex-row md:items-center"
                >
                  <span className="flex w-full min-w-0 flex-col gap-1 md:flex-1 md:flex-row md:items-baseline md:gap-3">
                    <span className="card-title truncate">{template.name}</span>
                    <span className="code-mono truncate">{template.slug}</span>
                    <span className="card-text w-full truncate md:w-auto md:min-w-0 md:flex-1">
                      {template.subject}
                    </span>
                  </span>
                  <span className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 md:w-auto md:shrink-0 md:justify-end">
                    <span className="label-mono">{variableCount(template.variables.length)}</span>
                    <span className="card-text whitespace-nowrap" title={formatTime(template.updatedAt)}>
                      Updated {timeAgo({ seconds: template.updatedAt, now })} by {template.updatedBy}
                    </span>
                  </span>
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </Screen>
  );
}
