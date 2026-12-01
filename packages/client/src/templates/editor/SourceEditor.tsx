import { useImperativeHandle, useMemo, useRef, type ReactElement, type Ref } from "react";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { javascript } from "@codemirror/lang-javascript";
import { EditorView } from "@codemirror/view";
import { useMediaQuery } from "../../components";
import { codeHighlight, editorTheme } from "./codemirror.ts";
import { headChange, importChange, type SourceChange } from "./insert.ts";
import { useDark } from "./useDark.ts";

const SOURCE_SETUP = {
  lineNumbers: true,
  bracketMatching: true,
  closeBrackets: true,
  autocompletion: false,
  completionKeymap: false,
  foldGutter: false,
  highlightActiveLineGutter: false,
  syntaxHighlighting: false,
  tabSize: 2,
} as const;

/** What a caller can do to the editor besides setting its value. */
export interface SourceEditorHandle {
  /**
   * Puts a tag where the cursor is, replacing what is selected, and makes sure
   * the template imports the react-email component the tag uses. The new tag
   * ends up selected, so it is easy to see and to move.
   */
  insert({ text, component }: { text: string; component: string }): void;
  /**
   * Puts `<Font />` tags in the template's head, making sure it imports `Font`
   * and `Head`. A template with no `<Html>` gets a `<Head>` holding the tags
   * where the cursor is. The new tags end up selected.
   */
  insertInHead({ tags }: { tags: readonly string[] }): void;
}

/**
 * Makes a change and the imports it needs in one transaction, then selects the
 * part of the inserted text that `range` names, scrolls it into view and
 * focuses the editor.
 */
function place({
  view,
  components,
  change,
  range,
}: {
  view: EditorView;
  components: readonly string[];
  change: SourceChange;
  range: { from: number; to: number };
}): void {
  const added = importChange({ source: view.state.doc.toString(), components });
  const to = change.to ?? change.at;
  // The import goes first, so a change at the same position ends up after it.
  const changes = view.state.changes([
    ...(added ? [{ from: added.at, insert: added.insert }] : []),
    { from: change.at, to, insert: change.insert },
  ]);
  const start = changes.mapPos(to, 1) - change.insert.length;
  view.dispatch({
    changes,
    // The head is the start, so that is what scrolls into view, not the end of a long line.
    selection: { anchor: start + range.to, head: start + range.from },
    scrollIntoView: true,
    userEvent: "input",
  });
  view.focus();
}

/** The template's source in an editable CodeMirror editor. */
export function SourceEditor(props: {
  value: string;
  onChange: (value: string) => void;
  /** Marks the editor as having a problem (a red border). */
  invalid?: boolean;
  /** The accessible name of the editor. */
  label: string;
  ref?: Ref<SourceEditorHandle>;
}): ReactElement {
  const { value, onChange, invalid = false, label, ref } = props;
  const dark = useDark();
  const wide = useMediaQuery("(min-width: 768px)");
  const editor = useRef<ReactCodeMirrorRef>(null);

  useImperativeHandle(
    ref,
    () => ({
      insert({ text, component }) {
        const view = editor.current?.view;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        place({
          view,
          components: [component],
          change: { at: from, to, insert: text },
          range: { from: 0, to: text.length },
        });
      },
      insertInHead({ tags }) {
        const view = editor.current?.view;
        if (!view) return;
        // Without an <Html> to hold a head, the head goes where the cursor is, like an image.
        const { from, to } = view.state.selection.main;
        const wrapped = `<Head>\n${tags.map((tag) => tag.replace(/^/gm, "  ")).join("\n")}\n</Head>`;
        const change = headChange({ source: view.state.doc.toString(), tags }) ?? {
          at: from,
          to,
          insert: wrapped,
          tagRange: { from: 0, to: wrapped.length },
        };
        place({ view, components: ["Font", "Head"], change, range: change.tagRange });
      },
    }),
    [],
  );

  const extensions = useMemo(
    () => [
      javascript({ jsx: true, typescript: true }),
      codeHighlight,
      EditorView.contentAttributes.of({
        "aria-label": label,
        ...(invalid ? { "aria-invalid": "true" } : {}),
      }),
      editorTheme({ dark }),
    ],
    [dark, invalid, label],
  );

  return (
    <div
      className={`h-full min-h-[320px] overflow-hidden border bg-surface-1 transition-colors focus-within:border-brand ${
        invalid ? "border-destructive" : "border-border"
      }`}
      style={{ fontSize: wide ? "14px" : "16px" }}
    >
      {/* The library wraps the editor in a div of its own. It has to fill this box too, or the editor grows with its content and is clipped instead of scrolling. */}
      <CodeMirror
        ref={editor}
        className="h-full"
        value={value}
        height="100%"
        theme="none"
        extensions={extensions}
        onChange={onChange}
        indentWithTab
        basicSetup={SOURCE_SETUP}
      />
    </div>
  );
}
