/** The image formats the gallery takes. SVG is left out: mail clients do not show it. */
export const IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;

export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

/** The largest image the gallery takes, in bytes. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** `pending` until the file is confirmed to be in storage; only `ready` images are listed. */
export type ImageStatus = "pending" | "ready";

export const IMAGE_STATUSES: readonly ImageStatus[] = ["pending", "ready"];

/** One image of the gallery: a file in storage with a public address a template can point at. */
export interface GalleryImage {
  id: string;
  /** The public address, for an `<Img src>`. */
  url: string;
  /** The storage's own id for the file, needed to delete it there. */
  assetId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  /** In pixels, as the browser measured them at upload, or null when it could not. */
  width: number | null;
  height: number | null;
  /** The text a mail client shows when the image does not load. */
  alt: string;
  status: ImageStatus;
  /** The email of who uploaded it. */
  uploadedBy: string;
  /** The user id of who uploaded it. Only they can delete the file from storage. */
  uploaderId: string;
  createdAt: number;
}

/** What the browser says about a file before it uploads it. */
export interface ImageUploadRequest {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
}

/** Which images to list. Pages start at 1. */
export interface ImageFilter {
  /** Matched against the filename and the alt text. */
  search?: string;
  page?: number;
  pageSize?: number;
}

/** A template that uses an image, as much as a link to it needs. */
export interface ImageUsage {
  id: string;
  slug: string;
  name: string;
}

/** An image as the gallery lists it, with how many templates point at it. */
export type ListedImage = GalleryImage & { usageCount: number };
