import { ApiError, api, unwrap, type GalleryImage } from "../api.ts";
import { fileProblem } from "./images.ts";

/** The outside world an upload touches, so a test can stand in for it. */
export interface UploadSteps {
  /** Asks the server for the image row and the address to send the bytes to. */
  prepare(request: {
    filename: string;
    mimeType: string;
    sizeBytes: number;
    width: number | null;
    height: number | null;
  }): Promise<{ image: GalleryImage; uploadUrl: string }>;
  /** Sends the bytes. Resolves to whether storage took them. */
  put({ uploadUrl, file }: { uploadUrl: string; file: Blob }): Promise<boolean>;
  /** Confirms once. Resolves to the ready image, or null when storage has not caught up yet. */
  confirm(id: string): Promise<GalleryImage | null>;
  /** Waits before another confirm. */
  wait(milliseconds: number): Promise<void>;
}

/** How many times an upload is confirmed before giving up. */
export const CONFIRM_TRIES = 5;

/** How long to wait between confirms, in milliseconds. */
export const CONFIRM_WAIT_MS = 700;

/** Uploads one file and resolves to the ready image. Rejects with an Error whose message is for the person. */
export async function uploadImage({
  file,
  size,
  steps,
}: {
  file: File;
  /** The image's pixel size, or null when the browser could not read it. */
  size: { width: number; height: number } | null;
  steps: UploadSteps;
}): Promise<GalleryImage> {
  const problem = fileProblem(file);
  if (problem !== null) throw new Error(problem);

  const { image, uploadUrl } = await steps.prepare({
    filename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    width: size === null ? null : size.width,
    height: size === null ? null : size.height,
  });

  const taken = await steps.put({ uploadUrl, file });
  if (!taken) throw new Error(`${file.name} could not be uploaded`);

  for (let attempt = 0; attempt < CONFIRM_TRIES; attempt += 1) {
    const confirmed = await steps.confirm(image.id);
    if (confirmed !== null) return confirmed;
    if (attempt < CONFIRM_TRIES - 1) await steps.wait(CONFIRM_WAIT_MS);
  }

  throw new Error(`${file.name} was uploaded but storage has not confirmed it. Try again in a moment`);
}

/** The real steps: the api, fetch and a timer. */
export function browserSteps(): UploadSteps {
  return {
    prepare: (request) => unwrap(api.images.post(request)),
    put: async ({ uploadUrl, file }) => {
      try {
        const response = await fetch(uploadUrl, {
          method: "PUT",
          body: file,
          headers: { "content-type": file.type },
        });
        return response.ok;
      } catch {
        return false;
      }
    },
    confirm: async (id) => {
      try {
        const { image } = await unwrap(api.images({ id }).confirm.post());
        return image;
      } catch (error) {
        if (error instanceof ApiError && error.code === "UPLOAD_INCOMPLETE") return null;
        throw error;
      }
    },
    wait: (milliseconds) => {
      const { promise, resolve } = Promise.withResolvers<void>();
      setTimeout(resolve, milliseconds);
      return promise;
    },
  };
}

/**
 * Reads an image file's pixel size in the browser, or null when it cannot be
 * decoded. Not unit tested because bun test has no DOM.
 */
export async function measure(file: Blob): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}
