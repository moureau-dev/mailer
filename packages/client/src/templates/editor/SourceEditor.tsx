import { useMemo, type ReactElement } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { javascript } from "@codemirror/lang-javascript";
import { EditorView } from "@codemirror/view";
import { useMediaQuery } from "../../components";
import { codeHighlight, editorTheme } from "./codemirror.ts";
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

/** The template's source in an editable CodeMirror editor. */
export function SourceEditor(props: {
  value: string;
  onChange: (value: string) => void;
  /** Marks the editor as having a problem (a red border). */
  invalid?: boolean;
  /** The accessible name of the editor. */
  label: string;
}): ReactElement {
  const { value, onChange, invalid = false, label } = props;
  const dark = useDark();
  const wide = useMediaQuery("(min-width: 768px)");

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
