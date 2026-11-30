import type { ReactElement } from "react";
import { Dialog } from "radix-ui";
import type { ListedImage } from "../api.ts";
import { Action } from "../components/index.ts";
import { GalleryResults } from "./GalleryResults.tsx";
import { GallerySearch } from "./GallerySearch.tsx";
import { UploadControl } from "./UploadControl.tsx";
import { UploadNotes } from "./UploadNotes.tsx";
import { useGallery } from "./useGallery.ts";
import { useReturnFocus } from "./useReturnFocus.ts";

/** The dialog the template editor opens to choose an image. */
export function ImagePicker({
  open,
  onClose,
  onPick,
  onClosed,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (image: ListedImage) => void;
  /**
   * Called once the dialog is gone. Answering true says the caller put the
   * focus somewhere itself; otherwise it goes back to where it was.
   */
  onClosed?: () => boolean;
}): ReactElement {
  const focus = useReturnFocus();
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          onOpenAutoFocus={focus.remember}
          onCloseAutoFocus={(event) => {
            if (onClosed?.() === true) event.preventDefault();
            else focus.restore(event);
          }}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2.5rem)] w-[calc(100vw-2.5rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto border border-border bg-surface-1 p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="card-title">Choose an image</Dialog.Title>
              <Dialog.Description className="help-text">
                Pick an image to use in this template.
              </Dialog.Description>
            </div>
            <Action tone="secondary" size="inline" onClick={onClose}>
              Close
            </Action>
          </div>
          {open && <PickerBody onPick={onPick} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PickerBody({ onPick }: { onPick: (image: ListedImage) => void }): ReactElement {
  const gallery = useGallery();
  const upload = (
    <UploadControl busy={gallery.uploading !== null} onFiles={gallery.uploadFiles} />
  );

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <GallerySearch value={gallery.search} onChange={gallery.setSearch} />
        {upload}
      </div>
      <UploadNotes uploading={gallery.uploading} errors={gallery.uploadErrors} />
      <GalleryResults
        page={gallery.page}
        loading={gallery.loading}
        error={gallery.error}
        query={gallery.appliedSearch}
        variant="picker"
        emptyAction={upload}
        onRetry={gallery.reload}
        onClearSearch={gallery.clearSearch}
        onOpen={onPick}
        goToPage={gallery.goToPage}
      />
    </>
  );
}
