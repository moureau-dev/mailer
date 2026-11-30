import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { Extension } from "@uiw/react-codemirror";

/**
 * The editor's colours and type, from the page's own tokens. The default
 * highlight style is turned off in `basicSetup` so these tokens rule.
 */
export function editorTheme({ dark }: { dark: boolean }): Extension {
  return EditorView.theme(
    {
      "&": {
        height: "100%",
        backgroundColor: "var(--surface-1)",
        color: "var(--foreground)",
      },
      "&.cm-focused": { outline: "none" },
      ".cm-scroller": {
        fontFamily: "var(--font-mono)",
        lineHeight: "1.65",
      },
      ".cm-content": { padding: "12px 0", caretColor: "var(--brand)" },
      ".cm-line": { padding: "0 14px" },
      ".cm-gutters": {
        backgroundColor: "var(--surface-1)",
        color: "var(--muted-foreground)",
        border: "none",
      },
      ".cm-gutterElement": { padding: "0 8px" },
      ".cm-activeLine": { backgroundColor: "var(--surface-2)" },
      "&:not(.cm-focused) .cm-activeLine": { backgroundColor: "transparent" },
      ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": {
        backgroundColor: "color-mix(in oklab, var(--brand) 28%, transparent)",
      },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--brand)" },
    },
    { dark },
  );
}

/** Syntax colours from the `--syntax-*` tokens. */
export const codeHighlight: Extension = syntaxHighlighting(
  HighlightStyle.define([
    {
      tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword, tags.definitionKeyword, tags.moduleKeyword],
      color: "var(--syntax-keyword)",
    },
    { tag: [tags.string, tags.special(tags.string), tags.regexp, tags.character], color: "var(--syntax-string)" },
    { tag: [tags.number, tags.bool, tags.null, tags.atom], color: "var(--syntax-number)" },
    {
      tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
      color: "var(--muted-foreground)",
      fontStyle: "italic",
    },
    { tag: [tags.propertyName, tags.attributeName], color: "var(--syntax-property)" },
    { tag: [tags.tagName, tags.typeName, tags.className], color: "var(--syntax-keyword)" },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: "var(--syntax-link)" },
    { tag: tags.definition(tags.variableName), color: "var(--foreground)" },
    { tag: tags.variableName, color: "var(--foreground)" },
    { tag: [tags.operator, tags.punctuation, tags.bracket, tags.separator], color: "var(--muted-foreground)" },
    { tag: tags.meta, color: "var(--muted-foreground)" },
  ]),
);
