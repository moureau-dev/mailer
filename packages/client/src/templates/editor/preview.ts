/** The four views of the preview panel, in the order the tabs show them. */
export type PreviewTab = "preview" | "html" | "text" | "react";

/** The four views of the preview panel, in the order the tabs show them. */
export const PREVIEW_TABS: readonly { tab: PreviewTab; label: string }[] = [
  { tab: "preview", label: "Preview" },
  { tab: "html", label: "HTML" },
  { tab: "text", label: "Plain text" },
  { tab: "react", label: "React" },
];

/** The two widths the rendered email can be looked at in. */
export type Viewport = "desktop" | "mobile";

/** The CSS width of the preview frame: 100% on desktop, 375px on mobile. */
export function frameWidth(viewport: Viewport): string {
  return viewport === "mobile" ? "375px" : "100%";
}

/** What the copy button copies on each tab, or null when the tab has nothing to copy. */
export function copyText({
  tab,
  html,
  text,
  source,
}: {
  tab: PreviewTab;
  html: string;
  text: string;
  source: string;
}): string | null {
  const value = tab === "preview" || tab === "html" ? html : tab === "text" ? text : source;
  return value === "" ? null : value;
}

const BASE_TAG = '<base target="_blank">';

/**
 * Text an email gives no font is drawn in a browser's serif, which no common
 * mail client does. This gives the frame their sans-serif instead. It has no
 * specificity, so anything the email says about fonts wins.
 */
const DEFAULT_FONT = "<style>:where(body){font-family:Arial,Helvetica,sans-serif}</style>";

/**
 * The document shown in the frame: the rendered HTML with a `<base
 * target="_blank">`, so a link never navigates the frame itself, and with the
 * default font of a mail client.
 */
export function frameDocument(html: string): string {
  const added = (/<base\b/i.test(html) ? "" : BASE_TAG) + DEFAULT_FONT;

  const head = /<head\b[^>]*>/i.exec(html);
  if (!head) return added + html;

  const end = head.index + head[0].length;
  return html.slice(0, end) + added + html.slice(end);
}

/**
 * Calls `run` once the arguments have stopped changing for `delayMs`, and drops the
 * result of a call that a newer one has overtaken. Returns a function to cancel.
 */
export function debounced<T, R>({
  delayMs,
  run,
  onResult,
  onError,
}: {
  delayMs: number;
  run: (input: T) => Promise<R>;
  onResult: (result: R) => void;
  onError: (error: unknown) => void;
}): { call: (input: T) => void; cancel: () => void } {
  let timer: Timer | undefined;
  let generation = 0;

  function call(input: T): void {
    clearTimeout(timer);
    const ticket = ++generation;
    timer = setTimeout(() => {
      timer = undefined;
      void run(input).then(
        (result) => {
          if (ticket === generation) onResult(result);
        },
        (error: unknown) => {
          if (ticket === generation) onError(error);
        },
      );
    }, delayMs);
  }

  function cancel(): void {
    generation += 1;
    clearTimeout(timer);
    timer = undefined;
  }

  return { call, cancel };
}
