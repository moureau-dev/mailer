import { useState, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { Dialog } from "radix-ui";
import { CircleAlertIcon } from "lucide-react";
import { api, unwrap, type GalleryImage, type ImageUsage, type ListedImage } from "../api.ts";
import {
  Action,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  Field,
  Skeleton,
  formatTime,
  useLoad,
} from "../components/index.ts";
import { placePath, type Place } from "../shell/index.ts";
import { dimensionsLabel, formatBytes, imageTag } from "./images.ts";
import { useReturnFocus } from "./useReturnFocus.ts";

/** One image in full, with its address, its tag, its alt text and the templates that use it. */
export function ImageDetailDialog({
  image,
  onClose,
  onChanged,
  onDeleted,
  onNavigate,
}: {
  image: ListedImage | null;
  onClose: () => void;
  onChanged: (image: GalleryImage) => void;
  onDeleted: (fileDeleted: boolean) => void;
  onNavigate: (place: Place) => void;
}): ReactElement {
  const focus = useReturnFocus();
  return (
    <Dialog.Root
      open={image !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          onOpenAutoFocus={focus.remember}
          onCloseAutoFocus={focus.restore}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2.5rem)] w-[calc(100vw-2.5rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto border border-border bg-surface-1 p-5"
        >
          {image !== null && (
            <DetailBody
              key={image.id}
              image={image}
              onClose={onClose}
              onChanged={onChanged}
              onDeleted={onDeleted}
              onNavigate={onNavigate}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function DetailBody({
  image,
  onClose,
  onChanged,
  onDeleted,
  onNavigate,
}: {
  image: ListedImage;
  onClose: () => void;
  onChanged: (image: GalleryImage) => void;
  onDeleted: (fileDeleted: boolean) => void;
  onNavigate: (place: Place) => void;
}): ReactElement {
  const details = useLoad<{ image: GalleryImage; templates: ImageUsage[] }>({
    load: () => unwrap(api.images({ id: image.id }).get()),
  });
  const found = details.data;

  let body: ReactNode;
  if (details.error !== null) {
    body = (
      <EmptyState
        tone="error"
        icon={<CircleAlertIcon aria-hidden />}
        title="The image could not load"
        line={details.error}
        action={
          <Action tone="secondary" onClick={details.reload}>
            Try again
          </Action>
        }
      />
    );
  } else if (found === null) {
    body = (
      <div className="flex flex-col gap-4 md:flex-row">
        <div className="md:w-1/2">
          <Skeleton className="h-80" />
        </div>
        <div className="flex flex-col gap-2 md:w-1/2">
          <Skeleton variant="line" />
          <Skeleton variant="line" className="w-2/3" />
          <Skeleton variant="line" className="w-1/2" />
        </div>
      </div>
    );
  } else {
    body = (
      <Loaded
        image={found.image}
        templates={found.templates}
        onSaved={(saved) => {
          details.set({ image: saved, templates: found.templates });
          onChanged(saved);
        }}
        onDeleted={onDeleted}
        onNavigate={onNavigate}
        onClose={onClose}
      />
    );
  }

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Dialog.Title className="card-title truncate">{found?.image.filename ?? image.filename}</Dialog.Title>
          <Dialog.Description className="sr-only">
            The image, its address, its tag, and the templates that use it.
          </Dialog.Description>
        </div>
        <Action tone="secondary" size="inline" onClick={onClose}>
          Close
        </Action>
      </div>
      {body}
    </>
  );
}

function Loaded({
  image,
  templates,
  onSaved,
  onDeleted,
  onNavigate,
  onClose,
}: {
  image: GalleryImage;
  templates: ImageUsage[];
  onSaved: (image: GalleryImage) => void;
  onDeleted: (fileDeleted: boolean) => void;
  onNavigate: (place: Place) => void;
  onClose: () => void;
}): ReactElement {
  const [alt, setAlt] = useState(image.alt);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const tag = imageTag(image);
  const usageLine =
    templates.length === 1 ? "1 template still uses it." : `${templates.length} templates still use it.`;

  async function save() {
    if (saving || alt === image.alt) return;
    setSaving(true);
    setSaveError(null);
    try {
      const { image: saved } = await unwrap(api.images({ id: image.id }).patch({ alt }));
      onSaved(saved);
      setAlt(saved.alt);
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : "The alt text could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const { fileDeleted } = await unwrap(api.images({ id: image.id }).delete());
      onDeleted(fileDeleted);
    } catch (failure) {
      setDeleteError(failure instanceof Error ? failure.message : "The image could not be deleted.");
    } finally {
      setDeleting(false);
    }
  }

  function openTemplate(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate({ kind: "template", id });
    onClose();
  }

  const facts: { label: string; value: ReactNode }[] = [
    { label: "Filename", value: image.filename },
    { label: "Type", value: image.mimeType },
    { label: "Dimensions", value: dimensionsLabel(image) ?? "Unknown" },
    { label: "Size", value: formatBytes(image.sizeBytes) },
    { label: "Uploaded by", value: image.uploadedBy },
    { label: "Uploaded", value: formatTime(image.createdAt) },
  ];

  return (
    <>
      <div className="flex flex-col gap-5 md:flex-row md:items-start">
        <div className="min-w-0 md:w-1/2">
          <div className="flex max-h-[60vh] items-center justify-center bg-surface-2">
            <img
              src={image.url}
              alt={image.alt}
              loading="lazy"
              decoding="async"
              className="max-h-[60vh] w-full object-contain"
            />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-4 md:w-1/2">
          <dl className="grid gap-px border border-border bg-border md:grid-cols-[7rem_1fr]">
            {facts.map((fact) => (
              <div key={fact.label} className="contents">
                <dt className="label-mono bg-surface-1 px-3 py-2">{fact.label}</dt>
                <dd className="min-w-0 bg-surface-1 px-3 py-2 text-sm break-words text-foreground">
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>

          <section className="flex flex-col gap-2">
            <h3 className="label-mono">Address</h3>
            <code className="code-mono block break-all">{image.url}</code>
            <div>
              <CopyButton text={image.url} />
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <h3 className="label-mono">Tag</h3>
            <code className="code-block block break-all">{tag}</code>
            <div>
              <CopyButton text={tag} />
            </div>
          </section>

          <Field
            label="Alt text"
            hint="What a mail client shows when the image does not load."
            error={saveError ?? undefined}
          >
            {({ id, describedBy, invalid }) => (
              <div className="flex flex-col gap-2">
                <input
                  id={id}
                  type="text"
                  className="field-input"
                  maxLength={300}
                  value={alt}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  onChange={(event) => {
                    setAlt(event.target.value);
                    setSaveError(null);
                  }}
                />
                <div>
                  <Action
                    busy={saving}
                    disabled={saving || alt === image.alt}
                    onClick={() => void save()}
                  >
                    Save
                  </Action>
                </div>
              </div>
            )}
          </Field>

          <section className="flex flex-col gap-2">
            <h3 className="label-mono">Used in</h3>
            {templates.length === 0 ? (
              <p className="card-text">No template uses this image.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {templates.map((template) => (
                  <li key={template.id}>
                    <a
                      href={placePath({ kind: "template", id: template.id })}
                      onClick={(event) => openTemplate(event, template.id)}
                      className="inline-flex min-h-11 items-center text-sm text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
                    >
                      {template.name}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div>
            <Action tone="danger" onClick={() => setConfirming(true)}>
              Delete
            </Action>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirming}
        title="Delete this image?"
        line={
          <div className="flex flex-col gap-2">
            <p>The file is deleted too. The image stops showing in every email already sent with it.</p>
            {templates.length > 0 && <p>{usageLine}</p>}
          </div>
        }
        confirmLabel="Delete image"
        busy={deleting}
        error={deleteError ?? undefined}
        onConfirm={remove}
        onCancel={() => {
          if (deleting) return;
          setConfirming(false);
          setDeleteError(null);
        }}
      />
    </>
  );
}
