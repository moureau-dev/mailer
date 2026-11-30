import type { ReactElement } from "react";
import { ErrorNote } from "../components/index.ts";
import type { UploadProgress } from "./useGallery.ts";

/** The running batch and one line for each file of it that failed. */
export function UploadNotes({
  uploading,
  errors,
}: {
  uploading: UploadProgress | null;
  errors: string[];
}): ReactElement | null {
  if (uploading === null && errors.length === 0) return null;
  const current = uploading === null ? 0 : Math.min(uploading.done + 1, uploading.total);

  return (
    <div className="flex flex-col gap-1">
      {uploading !== null && (
        <p role="status" aria-live="polite" className="card-text">
          Uploading {current} of {uploading.total}
        </p>
      )}
      {errors.map((message, index) => (
        <ErrorNote key={`${index}:${message}`} message={message} />
      ))}
    </div>
  );
}
