import type { ReactElement } from "react";
import type { TemplateVariable } from "../../api.ts";
import { CopyButton } from "../../components";
import { sdkSnippet } from "./draft.ts";

/** A ready to paste call that sends a template with its sample values. */
export function Snippet({ slug, variables }: { slug: string; variables: TemplateVariable[] }): ReactElement {
  const snippet = sdkSnippet({ slug, variables });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="label-mono">Send it from your code</h2>
        <CopyButton text={snippet} label="Copy snippet" />
      </div>
      <pre className="code-block">
        <code>{snippet}</code>
      </pre>
    </div>
  );
}
