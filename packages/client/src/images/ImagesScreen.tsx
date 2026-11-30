import { useRef, useState, type DragEvent, type ReactElement } from "react";
import { Action, Screen } from "../components/index.ts";
import type { ListedImage } from "../api.ts";
import type { Place } from "../shell/index.ts";
import { GalleryResults } from "./GalleryResults.tsx";
import { GallerySearch } from "./GallerySearch.tsx";
import { ImageDetailDialog } from "./ImageDetailDialog.tsx";
import { UploadControl } from "./UploadControl.tsx";
import { UploadNotes } from "./UploadNotes.tsx";
import { useGallery } from "./useGallery.ts";

const DELETE_NOTICE =
  "The image left the gallery, but its file stays in storage: only the person who uploaded it can delete the file.";

/** The gallery: every image the instance holds, with the way to upload more and look at one. */
export function ImagesScreen({ onNavigate }: { onNavigate: (place: Place) => void }): ReactElement {
  const gallery = useGallery();
  const [selected, setSelected] = useState<ListedImage | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  function carriesFiles(event: DragEvent<HTMLElement>): boolean {
    return event.dataTransfer.types.includes("Files");
  }

  function enter(event: DragEvent<HTMLElement>) {
    if (!carriesFiles(event)) return;
    dragDepth.current += 1;
    setDragging(true);
  }

  function over(event: DragEvent<HTMLElement>) {
    if (!carriesFiles(event)) return;
    event.preventDefault();
  }

  function leave(event: DragEvent<HTMLElement>) {
    if (!carriesFiles(event)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }

  function drop(event: DragEvent<HTMLElement>) {
    if (!carriesFiles(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    gallery.uploadFiles(Array.from(event.dataTransfer.files));
  }

  const upload = (
    <UploadControl busy={gallery.uploading !== null} onFiles={gallery.uploadFiles} />
  );

  return (
    <div
      onDragEnter={enter}
      onDragOver={over}
      onDragLeave={leave}
      onDrop={drop}
      className={`flex flex-col gap-4 border-2 ${dragging ? "border-brand" : "border-transparent"}`}
    >
      {dragging && <p className="label-mono text-brand">Drop to upload</p>}
      <Screen
        title="Images"
        help="Upload an image once and use its address in any template."
        actions={upload}
      >
        <GallerySearch value={gallery.search} onChange={gallery.setSearch} />
        <UploadNotes uploading={gallery.uploading} errors={gallery.uploadErrors} />
        {notice !== null && (
          <div className="flex flex-col gap-2 border border-border bg-surface-1 p-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="card-text">{notice}</p>
            <div className="shrink-0">
              <Action tone="secondary" size="inline" onClick={() => setNotice(null)}>
                Dismiss
              </Action>
            </div>
          </div>
        )}
        <GalleryResults
          page={gallery.page}
          loading={gallery.loading}
          error={gallery.error}
          query={gallery.appliedSearch}
          variant="screen"
          emptyAction={upload}
          onRetry={gallery.reload}
          onClearSearch={gallery.clearSearch}
          onOpen={setSelected}
          goToPage={gallery.goToPage}
        />
      </Screen>
      <ImageDetailDialog
        image={selected}
        onClose={() => setSelected(null)}
        onChanged={gallery.replace}
        onDeleted={(fileDeleted) => {
          setSelected(null);
          if (!fileDeleted) setNotice(DELETE_NOTICE);
          gallery.reload();
        }}
        onNavigate={onNavigate}
      />
    </div>
  );
}
