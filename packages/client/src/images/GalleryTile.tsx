import type { ReactElement } from "react";
import type { ListedImage } from "../api.ts";
import { dimensionsLabel, formatBytes, usageLabel } from "./images.ts";

/** One image of the grid: a thumbnail, its filename, its size and how many templates use it. */
export function GalleryTile({
  image,
  onOpen,
}: {
  image: ListedImage;
  onOpen: (image: ListedImage) => void;
}): ReactElement {
  const facts = [dimensionsLabel(image), formatBytes(image.sizeBytes)]
    .filter((part): part is string => part !== null)
    .join(" · ");

  return (
    <button
      type="button"
      onClick={() => onOpen(image)}
      aria-label={image.filename}
      className="flex min-w-0 flex-col gap-2 border border-border bg-surface-1 p-2 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
    >
      <div className="aspect-square w-full bg-surface-2">
        <img
          src={image.url}
          alt={image.alt === "" ? image.filename : image.alt}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-contain"
        />
      </div>
      <span className="card-title truncate">{image.filename}</span>
      <span className="truncate text-sm text-muted-foreground">{facts}</span>
      <span className="text-sm text-muted-foreground">{usageLabel(image.usageCount)}</span>
    </button>
  );
}
