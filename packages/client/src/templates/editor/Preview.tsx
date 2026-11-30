import { useId, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { MonitorIcon, SmartphoneIcon } from "lucide-react";
import { CopyButton, ErrorNote, Skeleton } from "../../components";
import { CodeView } from "./CodeView.tsx";
import { copyText, frameDocument, frameWidth, PREVIEW_TABS, type PreviewTab, type Viewport } from "./preview.ts";

/** The four views of a rendered template, its tabs, width toggle and copy button. */
export function Preview(props: {
  /** The last successful render, or null before the first one. */
  rendered: { html: string; text: string; subject: string } | null;
  /** The template's current source, for the React tab. */
  source: string;
  /** Why the latest render failed, or null. */
  error: string | null;
  /** Whether a render is on its way. */
  loading: boolean;
}): ReactElement {
  const { rendered, source, error, loading } = props;
  const [tab, setTab] = useState<PreviewTab>("preview");
  const [viewport, setViewport] = useState<Viewport>("desktop");
  const baseId = useId();
  const panelId = `${baseId}-panel`;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const copy = copyText({
    tab,
    html: rendered?.html ?? "",
    text: rendered?.text ?? "",
    source,
  });

  function moveTab(event: KeyboardEvent<HTMLDivElement>): void {
    const index = PREVIEW_TABS.findIndex((entry) => entry.tab === tab);
    if (index < 0) return;
    let next: number;
    if (event.key === "ArrowRight") next = (index + 1) % PREVIEW_TABS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + PREVIEW_TABS.length) % PREVIEW_TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = PREVIEW_TABS.length - 1;
    else return;
    event.preventDefault();
    const entry = PREVIEW_TABS[next];
    if (!entry) return;
    setTab(entry.tab);
    tabRefs.current[next]?.focus();
  }

  function body(): ReactElement | null {
    if (!rendered) {
      return loading ? <Skeleton className="min-h-full" /> : null;
    }
    if (tab === "preview") {
      return (
        <div className={`flex h-full justify-center overflow-auto bg-surface-2 p-3 ${error ? "opacity-50" : ""}`}>
          <iframe
            title="Email preview"
            srcDoc={frameDocument(rendered.html)}
            sandbox=""
            className="h-full max-w-full border-0 bg-white"
            style={{ width: frameWidth(viewport) }}
          />
        </div>
      );
    }
    const code = tab === "html" ? rendered.html : tab === "text" ? rendered.text : source;
    const language: "html" | "text" | "tsx" = tab === "html" ? "html" : tab === "text" ? "text" : "tsx";
    const label = tab === "html" ? "Rendered HTML" : tab === "text" ? "Plain text" : "React source";
    return (
      <div className={`h-full ${error ? "opacity-50" : ""}`}>
        <CodeView code={code} language={language} label={label} />
      </div>
    );
  }

  return (
    <section aria-label="Template preview" className="flex h-full min-h-[420px] flex-col gap-3">
      {error ? <ErrorNote message={error} /> : null}
      {error && !rendered ? null : (
        <>
          {tab === "preview" && rendered ? (
            <p className={`flex flex-wrap items-baseline gap-2 ${error ? "opacity-50" : ""}`}>
              <span className="label-mono">Subject</span>
              <span className="min-w-0 font-sans text-sm break-words">{rendered.subject}</span>
            </p>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col border border-border bg-surface-1">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border">
              <div
                role="tablist"
                aria-label="Preview views"
                onKeyDown={moveTab}
                className="flex min-w-0 overflow-x-auto"
              >
                {PREVIEW_TABS.map((entry, index) => {
                  const selected = entry.tab === tab;
                  return (
                    <button
                      key={entry.tab}
                      id={`${baseId}-tab-${entry.tab}`}
                      ref={(node) => {
                        tabRefs.current[index] = node;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls={panelId}
                      tabIndex={selected ? 0 : -1}
                      className="segment"
                      onClick={() => setTab(entry.tab)}
                    >
                      {entry.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 px-2 py-1">
                {loading && rendered ? (
                  <span className="label-mono" aria-live="polite">
                    Rendering
                  </span>
                ) : null}
                {tab === "preview" ? (
                  <div role="group" aria-label="Preview width" className="flex">
                    <button
                      type="button"
                      aria-label="Desktop width"
                      aria-pressed={viewport === "desktop"}
                      onClick={() => setViewport("desktop")}
                      className={`touch-target inline-flex items-center justify-center border ${
                        viewport === "desktop"
                          ? "border-brand bg-brand-muted text-foreground"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      <MonitorIcon className="size-4" aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label="Mobile width"
                      aria-pressed={viewport === "mobile"}
                      onClick={() => setViewport("mobile")}
                      className={`touch-target -ml-px inline-flex items-center justify-center border ${
                        viewport === "mobile"
                          ? "border-brand bg-brand-muted text-foreground"
                          : "border-border text-muted-foreground"
                      }`}
                    >
                      <SmartphoneIcon className="size-4" aria-hidden />
                    </button>
                  </div>
                ) : null}
                {copy !== null ? <CopyButton text={copy} /> : null}
              </div>
            </div>
            <div
              id={panelId}
              role="tabpanel"
              aria-labelledby={`${baseId}-tab-${tab}`}
              aria-busy={loading}
              tabIndex={0}
              className="relative min-h-0 flex-1 focus-visible:outline-none"
            >
              {body()}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
