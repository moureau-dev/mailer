import type { ReactElement } from "react";
import type { ListedImage } from "../api.ts";
import { GalleryTile } from "./GalleryTile.tsx";

/** Whether the grid is on the screen or in the picker. */
export type GalleryVariant = "screen" | "picker";

/** The columns each variant uses. */
export const GRID_COLUMNS: Record<GalleryVariant, string> = {
  screen: "grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6",
  picker: "grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6",
};

/** A grid of image tiles. */
export function GalleryGrid({
  images,
  variant,
  onOpen,
}: {
  images: ListedImage[];
  variant: GalleryVariant;
  onOpen: (image: ListedImage) => void;
}): ReactElement {
  return (
    <div className={GRID_COLUMNS[variant]}>
      {images.map((image) => (
        <GalleryTile key={image.id} image={image} onOpen={onOpen} />
      ))}
    </div>
  );
}
