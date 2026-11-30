import type { ReactElement } from "react";
import { Field } from "../components/index.ts";

/** The gallery's search field. */
export function GallerySearch({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}): ReactElement {
  return (
    <div className="w-full sm:max-w-xs">
      <Field label="Search">
        {({ id, describedBy }) => (
          <input
            id={id}
            type="search"
            className="field-input"
            placeholder="Filename or alt text"
            value={value}
            aria-describedby={describedBy}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </Field>
    </div>
  );
}
