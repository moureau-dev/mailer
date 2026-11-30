import { useMemo, type ReactElement } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { EditorView } from "@codemirror/view";
import { codeHighlight, editorTheme } from "./codemirror.ts";
import { useDark } from "./useDark.ts";

const VIEW_SETUP = {
  lineNumbers: true,
  bracketMatching: true,
  closeBrackets: false,
  autocompletion: false,
  completionKeymap: false,
  foldGutter: false,
  highlightActiveLine: false,
  highlightActiveLineGutter: false,
  syntaxHighlighting: false,
} as const;

/** A read-only CodeMirror view of rendered HTML, plain text or the template's source. */
export function CodeView(props: {
  code: string;
  language: "html" | "tsx" | "text";
  label: string;
}): ReactElement {
  const { code, language, label } = props;
  const dark = useDark();

  const extensions = useMemo(() => {
    const highlighting = language === "html" ? [html()] : language === "tsx" ? [javascript({ jsx: true, typescript: true })] : [];
    return [
      ...highlighting,
      codeHighlight,
      EditorView.contentAttributes.of({ "aria-label": label }),
      ...(language === "text" ? [EditorView.lineWrapping] : []),
      editorTheme({ dark }),
    ];
  }, [dark, language, label]);

  return (
    <div className="h-full overflow-hidden bg-surface-1 text-base md:text-sm">
      <CodeMirror
        className="h-full"
        value={code}
        height="100%"
        theme="none"
        extensions={extensions}
        editable={false}
        readOnly
        basicSetup={VIEW_SETUP}
      />
    </div>
  );
}
