import { Basebox } from "@moureau/basebox";
import { MailerError } from "../../types";

/** A place to upload one file, and where it will be public afterwards. */
export interface UploadTicket {
  /** The storage's id for the file. */
  assetId: string;
  /** Where the browser sends the file's bytes, with one PUT. Short-lived. */
  uploadUrl: string;
  /** The file's public address once it is uploaded. */
  publicUrl: string;
}

/** What storage says a file is. */
export interface StoredObject {
  mimeType: string | null;
  sizeBytes: number | null;
}

/** File storage for the gallery, acting as the signed-in person. */
export interface Storage {
  /** Asks for a place to upload a file. */
  requestUpload({
    sessionId,
    filename,
    mimeType,
    sizeBytes,
  }: {
    sessionId: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<UploadTicket>;
  /** What is at a public address, or null when nothing is. */
  stat(url: string): Promise<StoredObject | null>;
  /** Deletes a file. False when the storage refuses, such as for a file another person uploaded. */
  remove({ sessionId, assetId }: { sessionId: string; assetId: string }): Promise<boolean>;
}

/** Storage on Basebox's CDN. */
export function baseboxStorage({
  publicKey,
  baseUrl,
  fetch,
}: {
  publicKey: string;
  baseUrl?: string | null;
  /** The fetch used to look at a public address. Defaults to the global one. */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
}): Storage {
  const basebox = new Basebox({ publicKey, ...(baseUrl ? { baseUrl } : {}) });
  const look = fetch ?? ((input: string, init?: RequestInit) => globalThis.fetch(input, init));

  return {
    async requestUpload({ sessionId, filename, mimeType, sizeBytes }: {
      sessionId: string;
      filename: string;
      mimeType: string;
      sizeBytes: number;
    }): Promise<UploadTicket> {
      try {
        const client = basebox.client({ sessionId });
        const answer = await client.cdn.upload({
          filename,
          content_type: mimeType,
          size: sizeBytes,
        });
        if (answer.error || !answer.data) {
          throw uploadError(answer.status);
        }
        return {
          assetId: answer.data.asset.id,
          uploadUrl: answer.data.uploadUrl,
          publicUrl: answer.data.asset.publicUrl,
        };
      } catch (error) {
        if (error instanceof MailerError) throw error;
        throw uploadError(statusOf(error));
      }
    },

    async stat(url: string): Promise<StoredObject | null> {
      try {
        if (new URL(url).protocol !== "https:") return null;
      } catch {
        return null;
      }

      // A GET whose body is never read: Basebox's CDN leaves the length out of
      // its answer to a HEAD, and the length is what says how large the file is.
      let response: Response;
      try {
        response = await look(url, { method: "GET" });
      } catch {
        return null;
      }
      await response.body?.cancel().catch(() => undefined);
      if (!response.ok) return null;

      const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
      const length = response.headers.get("content-length")?.trim() ?? "";
      return {
        mimeType: type === "" ? null : type,
        sizeBytes: /^\d+$/.test(length) ? Number(length) : null,
      };
    },

    async remove({ sessionId, assetId }: { sessionId: string; assetId: string }): Promise<boolean> {
      try {
        const client = basebox.client({ sessionId });
        const answer = await client.cdn.delete(assetId);
        if (answer.error || !answer.data) return false;
        return "deleted" in answer.data && answer.data.deleted === true;
      } catch {
        return false;
      }
    },
  };
}

/** Storage that keeps everything in memory, for tests. */
export class MemoryStorage implements Storage {
  /** Every ticket handed out so far, oldest first, with what was asked for. */
  readonly tickets: (UploadTicket & {
    sessionId: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  })[] = [];
  /** The asset ids removed so far. */
  readonly removed: string[] = [];
  /** When set, requestUpload fails with this message. */
  failure: string | null = null;
  /** Session ids whose removals are refused, as storage refuses another person's file. */
  readonly refuses: Set<string> = new Set();

  private readonly baseUrl: string;
  private readonly objects = new Map<string, StoredObject>();
  private sequence = 0;

  constructor(options?: { baseUrl?: string }) {
    this.baseUrl = options?.baseUrl ?? "https://cdn.test";
  }

  /** Plays the browser's part: puts a file at a ticket's public address. */
  put({
    url,
    mimeType,
    sizeBytes,
  }: {
    url: string;
    mimeType: string | null;
    sizeBytes: number | null;
  }): void {
    this.objects.set(url, { mimeType, sizeBytes });
  }

  async requestUpload({
    sessionId,
    filename,
    mimeType,
    sizeBytes,
  }: {
    sessionId: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
  }): Promise<UploadTicket> {
    if (this.failure !== null) {
      throw new MailerError({ code: "STORAGE_FAILED", message: this.failure });
    }
    this.sequence += 1;
    const assetId = `asset-${this.sequence}`;
    const publicUrl = `${this.baseUrl}/${assetId}/${filename}`;
    const ticket: UploadTicket = {
      assetId,
      uploadUrl: `${publicUrl}?upload=1`,
      publicUrl,
    };
    this.tickets.push({ ...ticket, sessionId, filename, mimeType, sizeBytes });
    return ticket;
  }

  async stat(url: string): Promise<StoredObject | null> {
    const stored = this.objects.get(url);
    return stored ? { ...stored } : null;
  }

  async remove({ sessionId, assetId }: { sessionId: string; assetId: string }): Promise<boolean> {
    if (this.refuses.has(sessionId)) return false;
    const ticket = this.tickets.find((entry) => entry.assetId === assetId);
    if (!ticket) return false;
    this.removed.push(assetId);
    this.objects.delete(ticket.publicUrl);
    return true;
  }
}

/** The HTTP status a thrown Basebox error carries, or null. */
function statusOf(error: unknown): number | null {
  if (typeof error !== "object" || error === null || !("status" in error)) return null;
  const status = error.status;
  return typeof status === "number" ? status : null;
}

/** The refusal for an upload Basebox would not prepare. */
function uploadError(status: number | null): MailerError {
  if (status === 401) {
    return new MailerError({
      code: "UNAUTHORIZED",
      message: "The Basebox session cannot prepare an upload",
    });
  }
  return new MailerError({
    code: "STORAGE_FAILED",
    message:
      status === null
        ? "Could not prepare the upload"
        : `Could not prepare the upload: Basebox answered HTTP ${status}`,
    details: status === null ? {} : { status },
  });
}
