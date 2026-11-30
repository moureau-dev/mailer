import { asc, desc, eq } from "drizzle-orm";
import { MailerError, type Template, type TemplateInput, type TemplateSummary } from "../../../../types";
import { templates } from "../../schema.ts";
import { Repository } from "../repository.ts";

/** Whether a database error is the unique constraint on a template slug. */
function isSlugConflict(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (!("code" in error)) return false;
  return error.code === "SQLITE_CONSTRAINT_UNIQUE" && error.message.includes("templates.slug");
}

/** The refusal for a slug another template already has. */
function slugTaken(slug: string): MailerError {
  return new MailerError({
    code: "SLUG_TAKEN",
    message: `a template with the slug ${slug} already exists`,
    details: { slug },
  });
}

/** Email templates, by id and by slug. */
export class TemplatesRepository extends Repository {
  /** Stores a new template and returns it. */
  create({ input, by }: { input: TemplateInput; by: string }): Template {
    const now = this.now();
    try {
      return this.orm
        .insert(templates)
        .values({
          slug: input.slug,
          name: input.name,
          subject: input.subject,
          fromAddress: input.fromAddress ?? null,
          source: input.source,
          variables: input.variables,
          createdBy: by,
          updatedBy: by,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();
    } catch (error) {
      if (isSlugConflict(error)) throw slugTaken(input.slug);
      throw error;
    }
  }

  /** The template with this id, or null. */
  get(id: string): Template | null {
    return this.orm.select().from(templates).where(eq(templates.id, id)).get() ?? null;
  }

  /** The template with this slug, or null. */
  getBySlug(slug: string): Template | null {
    return this.orm.select().from(templates).where(eq(templates.slug, slug)).get() ?? null;
  }

  /** Every template without its source, most recently updated first. */
  list(): TemplateSummary[] {
    return this.orm
      .select({
        id: templates.id,
        slug: templates.slug,
        name: templates.name,
        subject: templates.subject,
        fromAddress: templates.fromAddress,
        variables: templates.variables,
        createdBy: templates.createdBy,
        updatedBy: templates.updatedBy,
        createdAt: templates.createdAt,
        updatedAt: templates.updatedAt,
      })
      .from(templates)
      .orderBy(desc(templates.updatedAt), asc(templates.name))
      .all();
  }

  /** Every template's source with enough to name it, for finding what a source refers to. */
  sources(): { id: string; slug: string; name: string; source: string }[] {
    return this.orm
      .select({ id: templates.id, slug: templates.slug, name: templates.name, source: templates.source })
      .from(templates)
      .orderBy(asc(templates.name))
      .all();
  }

  /** Replaces a template's fields and returns it, or null when there is no such id. */
  update({ id, input, by }: { id: string; input: TemplateInput; by: string }): Template | null {
    try {
      return (
        this.orm
          .update(templates)
          .set({
            slug: input.slug,
            name: input.name,
            subject: input.subject,
            fromAddress: input.fromAddress ?? null,
            source: input.source,
            variables: input.variables,
            updatedBy: by,
            updatedAt: this.now(),
          })
          .where(eq(templates.id, id))
          .returning()
          .get() ?? null
      );
    } catch (error) {
      if (isSlugConflict(error)) throw slugTaken(input.slug);
      throw error;
    }
  }

  /** Deletes a template. False when there was no such id. */
  delete(id: string): boolean {
    return this.orm.delete(templates).where(eq(templates.id, id)).returning({ id: templates.id }).get() !== undefined;
  }
}
