import { useRef, type ChangeEvent, type ReactElement } from "react";
import { Action } from "../components/index.ts";
import { ACCEPT_ATTRIBUTE } from "./images.ts";

/** A button that opens the file chooser, and the hidden input behind it. */
export function UploadControl({
  busy,
  onFiles,
  label = "Upload",
  size = "inline",
}: {
  busy: boolean;
  onFiles: (files: File[]) => void;
  label?: string;
  size?: "inline" | "full";
}): ReactElement {
  const input = useRef<HTMLInputElement>(null);

  function chosen(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files === null ? [] : Array.from(event.target.files);
    event.target.value = "";
    if (files.length > 0) onFiles(files);
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="hidden"
        onChange={chosen}
      />
      <Action busy={busy} disabled={busy} size={size} onClick={() => input.current?.click()}>
        {label}
      </Action>
    </>
  );
}
