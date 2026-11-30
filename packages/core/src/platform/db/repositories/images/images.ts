import { and, count, desc, eq, lt, sql, type SQL } from "drizzle-orm";
import type { GalleryImage, ImageFilter, Page } from "../../../../types";
import { images } from "../../schema.ts";
import { Repository } from "../repository.ts";

/** The page size when a filter names none. */
export const DEFAULT_IMAGE_PAGE_SIZE = 24;
/** The largest page a caller may ask for. */
export const MAX_IMAGE_PAGE_SIZE = 100;

/** What a new row is made from. It starts pending, with an empty alt text. */
export interface NewImage {
  url: string;
  assetId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  uploadedBy: string;
  uploaderId: string;
}

/** Escapes the characters LIKE treats as wildcards, so a search matches them literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** The image gallery. */
export class ImagesRepository extends Repository {
  /** Stores a new image as pending and returns it. */
  create({ image, at }: { image: NewImage; at?: number }): GalleryImage {
    const row = this.orm
      .insert(images)
      .values({
        url: image.url,
        assetId: image.assetId,
        filename: image.filename,
        mimeType: image.mimeType,
        sizeBytes: image.sizeBytes,
        width: image.width,
        height: image.height,
        alt: "",
        status: "pending",
        uploadedBy: image.uploadedBy,
        uploaderId: image.uploaderId,
        createdAt: at ?? this.now(),
      })
      .returning()
      .get();
    if (!row) throw new Error("the database did not return the inserted image");
    return row;
  }

  /** The image with this id, pending or ready, or null. */
  get(id: string): GalleryImage | null {
    return this.orm.select().from(images).where(eq(images.id, id)).get() ?? null;
  }

  /** One page of the ready images, newest first. */
  list(filter: ImageFilter = {}): Page<GalleryImage> {
    const page = filter.page !== undefined && Number.isInteger(filter.page) && filter.page >= 1 ? filter.page : 1;
    const pageSize =
      filter.pageSize === undefined || !Number.isInteger(filter.pageSize) || filter.pageSize < 1
        ? DEFAULT_IMAGE_PAGE_SIZE
        : Math.min(filter.pageSize, MAX_IMAGE_PAGE_SIZE);
    const conditions: SQL[] = [eq(images.status, "ready")];
    const search = filter.search?.trim() ?? "";
    if (search.length > 0) {
      const pattern = `%${escapeLike(search)}%`;
      conditions.push(
        sql`(${images.filename} LIKE ${pattern} ESCAPE '\\' OR ${images.alt} LIKE ${pattern} ESCAPE '\\')`,
      );
    }
    const where = and(...conditions);
    const items = this.orm
      .select()
      .from(images)
      .where(where)
      .orderBy(desc(images.createdAt), desc(images.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize)
      .all();
    const total = this.orm.select({ total: count() }).from(images).where(where).get()?.total ?? 0;
    return { items, page, pageSize, total };
  }

  /** Marks an image ready with what storage says the file really is. Null when there is no such id. */
  markReady({ id, mimeType, sizeBytes }: { id: string; mimeType: string; sizeBytes: number }): GalleryImage | null {
    return (
      this.orm
        .update(images)
        .set({ status: "ready", mimeType, sizeBytes })
        .where(eq(images.id, id))
        .returning()
        .get() ?? null
    );
  }

  /** Sets an image's alt text. Null when there is no such id. */
  updateAlt({ id, alt }: { id: string; alt: string }): GalleryImage | null {
    return this.orm.update(images).set({ alt }).where(eq(images.id, id)).returning().get() ?? null;
  }

  /** Deletes an image. False when there was no such id. */
  delete(id: string): boolean {
    return (
      this.orm
        .delete(images)
        .where(eq(images.id, id))
        .returning({ id: images.id })
        .all().length > 0
    );
  }

  /** Deletes every pending image created before `olderThan`, and returns how many. */
  prunePending(olderThan: number): number {
    return this.orm
      .delete(images)
      .where(and(eq(images.status, "pending"), lt(images.createdAt, olderThan)))
      .returning({ id: images.id })
      .all().length;
  }
}
