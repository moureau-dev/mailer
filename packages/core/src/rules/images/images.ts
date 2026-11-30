import {
  IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  MailerError,
  type ImageMimeType,
  type ImageUploadRequest,
  type ImageUsage,
} from "../../types";

/** The longest alt text an image may have. */
export const MAX_ALT_LENGTH = 300;
/** The longest filename the gallery keeps. */
export const MAX_FILENAME_LENGTH = 120;
/** The largest width or height the gallery records, in pixels. */
export const MAX_DIMENSION = 20_000;

const EXTENSIONS: Record<ImageMimeType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

type RefusalReason = "type" | "size" | "filename" | "dimensions" | "alt";

function refuse({ reason, message }: { reason: RefusalReason; message: string }): never {
  throw new MailerError({ code: "INVALID_IMAGE", message, details: { reason } });
}

function refuseType(): never {
  refuse({ reason: "type", message: "Images must be a PNG, JPEG, GIF or WebP file" });
}

function refuseSize(): never {
  const megabytes = MAX_IMAGE_BYTES / (1024 * 1024);
  refuse({ reason: "size", message: `Images must be between 1 byte and ${megabytes} MB` });
}

/** An upload request that passed every check, tidied. */
export interface CheckedUpload {
  filename: string;
  mimeType: ImageMimeType;
  sizeBytes: number;
  width: number | null;
  height: number | null;
}

/** Whether a type is one the gallery takes. */
export function isImageMimeType(value: string): value is ImageMimeType {
  return (IMAGE_MIME_TYPES as readonly string[]).includes(value);
}

/** The file extension that goes with a type, without the dot. */
export function extensionFor(mimeType: ImageMimeType): string {
  return EXTENSIONS[mimeType];
}

/** A filename that is safe to store and to put in an address, ending in the type's extension. */
export function safeFilename({ filename, mimeType }: { filename: string; mimeType: ImageMimeType }): string {
  const base = filename.split(/[/\\]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  const originalStem = dot > 0 ? base.slice(0, dot) : base;

  let stem = originalStem
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (stem === "") stem = "image";

  const extension = extensionFor(mimeType);
  const room = MAX_FILENAME_LENGTH - 1 - extension.length;
  stem = stem.slice(0, room).replace(/-+$/, "");

  return `${stem}.${extension}`;
}

/** Checks what the browser says about a file before it is uploaded. */
export function checkUpload(request: ImageUploadRequest): CheckedUpload {
  const mimeType = request.mimeType.trim().toLowerCase();
  if (!isImageMimeType(mimeType)) refuseType();

  const { sizeBytes } = request;
  if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_IMAGE_BYTES) refuseSize();

  if (typeof request.filename !== "string" || request.filename.trim() === "") {
    refuse({ reason: "filename", message: "The filename is empty" });
  }

  const width = request.width ?? null;
  const height = request.height ?? null;
  const hasWidth = width !== null;
  const hasHeight = height !== null;
  if (hasWidth !== hasHeight) {
    refuse({ reason: "dimensions", message: "The width and height must be given together" });
  }
  const dimensions = [width, height].filter((value): value is number => value !== null);
  if (dimensions.some((value) => !Number.isInteger(value) || value < 1 || value > MAX_DIMENSION)) {
    refuse({
      reason: "dimensions",
      message: `The width and height must each be between 1 and ${MAX_DIMENSION} pixels`,
    });
  }

  return {
    filename: safeFilename({ filename: request.filename, mimeType }),
    mimeType,
    sizeBytes,
    width,
    height,
  };
}

/** Checks what storage says a file really is, once it is uploaded. */
export function checkStored({
  mimeType,
  sizeBytes,
}: {
  mimeType: string | null;
  sizeBytes: number | null;
}): { mimeType: ImageMimeType; sizeBytes: number } {
  if (mimeType === null) refuseType();
  const type = mimeType.trim().toLowerCase();
  if (!isImageMimeType(type)) refuseType();

  if (sizeBytes === null || !Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_IMAGE_BYTES) {
    refuseSize();
  }

  return { mimeType: type, sizeBytes };
}

/** An alt text, trimmed and checked. */
export function checkAlt(alt: string): string {
  const text = alt.trim();
  if (text.length > MAX_ALT_LENGTH || /[\r\n]/.test(text)) {
    refuse({
      reason: "alt",
      message: `The alt text must be at most ${MAX_ALT_LENGTH} characters and on one line`,
    });
  }
  return text;
}

/** The templates whose source mentions an image's address, in the order given. */
export function usedIn({
  url,
  templates,
}: {
  url: string;
  templates: { id: string; slug: string; name: string; source: string }[];
}): ImageUsage[] {
  if (url === "") return [];
  return templates
    .filter((template) => template.source.includes(url))
    .map(({ id, slug, name }) => ({ id, slug, name }));
}
