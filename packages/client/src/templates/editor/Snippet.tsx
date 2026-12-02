import { useId, useState, type ReactElement } from "react";
import type { TemplateVariable } from "../../api.ts";
import { CopyButton } from "../../components";
import { sendSnippet, SNIPPET_KINDS, type SnippetKind } from "./draft.ts";

/** Ready to paste code that sends a template with its sample values: the SDK, a fetch, or curl. */
export function Snippet({ slug, variables }: { slug: string; variables: TemplateVariable[] }): ReactElement {
  const [kind, setKind] = useState<SnippetKind>("sdk");
  const baseId = useId();
  const snippet = sendSnippet({ kind, slug, variables, origin: window.location.origin });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="label-mono">Send it from your code</h2>
        <CopyButton text={snippet} label="Copy snippet" />
      </div>
      <div role="tablist" aria-label="Ways to send" className="flex overflow-x-auto border-b border-border">
        {SNIPPET_KINDS.map((entry) => (
          <button
            key={entry.kind}
            id={`${baseId}-tab-${entry.kind}`}
            type="button"
            role="tab"
            aria-selected={entry.kind === kind}
            aria-controls={`${baseId}-panel`}
            className="segment min-h-11"
            onClick={() => setKind(entry.kind)}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <pre id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${kind}`} className="code-block">
        <code>{snippet}</code>
      </pre>
    </div>
  );
}
