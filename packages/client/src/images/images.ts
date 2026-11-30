import type { GalleryImage } from "../api.ts";

/** The types the gallery takes. The server checks again; this is for a fast answer. */
export const ACCEPTED_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/gif", "image/webp"];

/** The value of a file input's accept attribute. */
export const ACCEPT_ATTRIBUTE: string = ACCEPTED_TYPES.join(",");

/** The largest file the gallery takes, in bytes. */
export const MAX_BYTES: number = 5 * 1024 * 1024;

/** How many images a page of the gallery shows. */
export const PAGE_SIZE: number = 24;

const KILOBYTE = 1024;
const MEGABYTE = 1024 * 1024;

/** A size for people: "0 B", "812 B", "1.4 KB", "2.0 MB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < KILOBYTE) return `${Math.round(bytes)} B`;
  if (bytes < MEGABYTE) return `${(bytes / KILOBYTE).toFixed(1)} KB`;
  return `${(bytes / MEGABYTE).toFixed(1)} MB`;
}

/** Why a file cannot be uploaded, in words for the person, or null when it can. */
export function fileProblem(file: { name: string; type: string; size: number }): string | null {
  const type = file.type.toLowerCase();
  if (!ACCEPTED_TYPES.includes(type)) return `${file.name} is not a PNG, JPEG, GIF or WebP image`;
  if (file.size > MAX_BYTES) {
    return `${file.name} is ${formatBytes(file.size)}. The limit is ${MAX_BYTES / MEGABYTE} MB`;
  }
  if (file.size === 0) return `${file.name} is empty`;
  return null;
}

/** "600 x 200" with a real multiplication sign, or null when the size is not known. */
export function dimensionsLabel(image: { width: number | null; height: number | null }): string | null {
  if (image.width === null || image.height === null) return null;
  return `${image.width} × ${image.height}`;
}

/** "Not used", "Used in 1 template", "Used in 3 templates". */
export function usageLabel(count: number): string {
  if (count <= 0) return "Not used";
  if (count === 1) return "Used in 1 template";
  return `Used in ${count} templates`;
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("{", "&#123;")
    .replaceAll("}", "&#125;");
}

/** The React Email tag for an image, ready to paste into a template. */
export function imageTag(image: Pick<GalleryImage, "url" | "alt" | "width" | "height">): string {
  const source = escapeAttribute(image.url);
  const alt = escapeAttribute(image.alt);
  const dimensions =
    image.width === null || image.height === null
      ? ""
      : ` width="${image.width}" height="${image.height}"`;
  return `<Img src="${source}" alt="${alt}"${dimensions} />`;
}

/** How many pages a total makes; at least 1. */
export function pageCount({ total, pageSize }: { total: number; pageSize: number }): number {
  if (pageSize < 1) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

/** "1-24 of 57", or "No images" for nothing. */
export function rangeLabel({ page, pageSize, total }: { page: number; pageSize: number; total: number }): string {
  if (total <= 0) return "No images";
  const start = (Math.max(1, page) - 1) * pageSize + 1;
  if (start > total) return `0 of ${total}`;
  const end = Math.min(page * pageSize, total);
  return `${start}-${end} of ${total}`;
}
