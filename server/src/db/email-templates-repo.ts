import { and, asc, count, eq } from 'drizzle-orm'
import { db } from './index.js'
import { emailTemplates, users, type EmailTemplate } from './schema.js'

export type EmailTemplateFields = Pick<EmailTemplate, 'name' | 'subject' | 'body'>

// Every function takes the host's id: a template is only ever read or changed by its owner.
const ownedBy = (id: string, userId: string) =>
  and(eq(emailTemplates.id, id), eq(emailTemplates.userId, userId))

/** The host's templates, by name. */
export async function findEmailTemplates(userId: string): Promise<EmailTemplate[]> {
  return db
    .select()
    .from(emailTemplates)
    .where(eq(emailTemplates.userId, userId))
    .orderBy(asc(emailTemplates.name), asc(emailTemplates.createdAt))
}

export async function countEmailTemplates(userId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(emailTemplates)
    .where(eq(emailTemplates.userId, userId))
  return row?.total ?? 0
}

/** One of the host's templates, or undefined when they have none with that id. */
export async function findEmailTemplate(
  id: string,
  userId: string,
): Promise<EmailTemplate | undefined> {
  const [template] = await db.select().from(emailTemplates).where(ownedBy(id, userId)).limit(1)
  return template
}

export async function createEmailTemplate(
  userId: string,
  fields: EmailTemplateFields,
): Promise<EmailTemplate> {
  const [created] = await db
    .insert(emailTemplates)
    .values({ ...fields, userId })
    .returning()
  return created!
}

/**
 * Gives a user their first template, once: the first call for a user creates it and every
 * later one does nothing, also after the user deleted it. A user who already has templates of
 * their own is not given another. True when the template was created.
 */
export async function giveFirstEmailTemplate(
  userId: string,
  fields: EmailTemplateFields,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Only one of two requests that arrive together gets the row back, and goes on.
    const [claimed] = await tx
      .update(users)
      .set({ defaultTemplateGiven: true })
      .where(and(eq(users.id, userId), eq(users.defaultTemplateGiven, false)))
      .returning({ id: users.id })
    if (!claimed) return false

    const [own] = await tx
      .select({ id: emailTemplates.id })
      .from(emailTemplates)
      .where(eq(emailTemplates.userId, userId))
      .limit(1)
    if (own) return false

    await tx.insert(emailTemplates).values({ ...fields, userId })
    return true
  })
}

/** Changes the given fields. Undefined when the host has no template with that id. */
export async function updateEmailTemplate(
  id: string,
  userId: string,
  fields: Partial<EmailTemplateFields>,
): Promise<EmailTemplate | undefined> {
  const [updated] = await db
    .update(emailTemplates)
    .set({ ...fields, updatedAt: new Date() })
    .where(ownedBy(id, userId))
    .returning()
  return updated
}

/**
 * Deletes a template. Guests who were invited with it get the built-in email when they are
 * emailed again. False when the host has no template with that id.
 */
export async function deleteEmailTemplate(id: string, userId: string): Promise<boolean> {
  const deleted = await db
    .delete(emailTemplates)
    .where(ownedBy(id, userId))
    .returning({ id: emailTemplates.id })
  return deleted.length > 0
}
