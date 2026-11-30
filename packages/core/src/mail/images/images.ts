import type { Db } from "../../platform/db";
import type { Storage } from "../../platform/storage";
import { checkAlt, checkStored, checkUpload, usedIn } from "../../rules/images";
import {
  isMailerError,
  MailerError,
  type GalleryImage,
  type ImageFilter,
  type ImageUploadRequest,
  type ImageUsage,
  type ListedImage,
  type Page,
  type User,
} from "../../types";

/** How long an upload may stay unconfirmed before its row is cleaned up, in seconds. */
export const PENDING_UPLOAD_SECONDS = 3_600;

/** What the gallery needs: the database, and the storage its files live in. */
export interface ImageDeps {
  db: Db;
  storage: Storage;
}

function notFound(id: string): MailerError {
  return new MailerError({ code: "IMAGE_NOT_FOUND", message: "Image not found", details: { id } });
}

/**
 * The first half of an upload. It checks what the browser says about the file,
 * asks storage for a place to put it as the signed-in person, and records the
 * image as pending. The browser then sends the bytes to `uploadUrl` itself.
 */
export async function prepareUpload({
  deps,
  request,
  sessionId,
  user,
}: {
  deps: ImageDeps;
  request: ImageUploadRequest;
  /** The caller's own storage session; the file is uploaded as them. */
  sessionId: string;
  user: Pick<User, "id" | "email">;
}): Promise<{ image: GalleryImage; uploadUrl: string }> {
  const checked = checkUpload(request);
  const ticket = await deps.storage.requestUpload({
    sessionId,
    filename: checked.filename,
    mimeType: checked.mimeType,
    sizeBytes: checked.sizeBytes,
  });
  const image = deps.db.images.create({
    image: {
      url: ticket.publicUrl,
      assetId: ticket.assetId,
      filename: checked.filename,
      mimeType: checked.mimeType,
      sizeBytes: checked.sizeBytes,
      width: checked.width,
      height: checked.height,
      uploadedBy: user.email,
      uploaderId: user.id,
    },
  });
  return { image, uploadUrl: ticket.uploadUrl };
}

/**
 * The second half of an upload. It looks at the file's public address and makes
 * the image ready with what storage says it really is. A file that is not there
 * yet is `UPLOAD_INCOMPLETE`, and the caller may try again. A file that turns
 * out not to be an allowed image is removed from the gallery and from storage.
 */
export async function confirmUpload({
  deps,
  id,
  sessionId,
}: {
  deps: ImageDeps;
  id: string;
  sessionId: string;
}): Promise<GalleryImage> {
  const image = deps.db.images.get(id);
  if (!image) throw notFound(id);
  if (image.status === "ready") return image;

  const stored = await deps.storage.stat(image.url);
  if (!stored) {
    throw new MailerError({
      code: "UPLOAD_INCOMPLETE",
      message: "The file has not arrived in storage yet",
      details: { id },
    });
  }

  let checked: { mimeType: string; sizeBytes: number };
  try {
    // A header storage does not send falls back to what was declared at the start.
    checked = checkStored({
      mimeType: stored.mimeType ?? image.mimeType,
      sizeBytes: stored.sizeBytes ?? image.sizeBytes,
    });
  } catch (error) {
    if (!isMailerError(error, "INVALID_IMAGE")) throw error;
    deps.db.images.delete(id);
    await deps.storage.remove({ sessionId, assetId: image.assetId });
    throw error;
  }

  const ready = deps.db.images.markReady({ id, mimeType: checked.mimeType, sizeBytes: checked.sizeBytes });
  if (!ready) throw notFound(id);
  return ready;
}

/** One page of the gallery, newest first, each image with its number of templates. */
export function listImages({ db, filter }: { db: Db; filter?: ImageFilter }): Page<ListedImage> {
  const page = db.images.list(filter);
  const templates = db.templates.sources();
  return {
    ...page,
    items: page.items.map((image) => ({ ...image, usageCount: usedIn({ url: image.url, templates }).length })),
  };
}

/** One image, and the templates whose source mentions its address. */
export function getImage({ db, id }: { db: Db; id: string }): { image: GalleryImage; templates: ImageUsage[] } {
  const image = db.images.get(id);
  if (!image) throw notFound(id);
  return { image, templates: usedIn({ url: image.url, templates: db.templates.sources() }) };
}

/** Sets an image's alt text. */
export function updateImage({ db, id, alt }: { db: Db; id: string; alt: string }): GalleryImage {
  const image = db.images.updateAlt({ id, alt: checkAlt(alt) });
  if (!image) throw notFound(id);
  return image;
}

/**
 * Removes an image from the gallery, then asks storage to delete its file as
 * the caller. Storage only deletes a file for the person who uploaded it, so
 * `fileDeleted` says whether the address stopped working.
 */
export async function deleteImage({
  deps,
  id,
  sessionId,
}: {
  deps: ImageDeps;
  id: string;
  sessionId: string;
}): Promise<{ fileDeleted: boolean }> {
  const image = deps.db.images.get(id);
  if (!image) throw notFound(id);
  deps.db.images.delete(id);
  return { fileDeleted: await deps.storage.remove({ sessionId, assetId: image.assetId }) };
}

/** Deletes the rows of uploads that were started and never confirmed, and returns how many. */
export function prunePendingUploads({ db, now }: { db: Db; now?: number }): number {
  const current = now ?? Math.floor(Date.now() / 1000);
  return db.images.prunePending(current - PENDING_UPLOAD_SECONDS);
}
