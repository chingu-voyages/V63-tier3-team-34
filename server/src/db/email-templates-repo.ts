import { eq } from 'drizzle-orm'
import { db } from './index.js'
import { emailTemplates, type EmailTemplate } from './schema.js'

/** The host's own invitation template, or undefined when they have not saved one. */
export async function findEmailTemplate(userId: string): Promise<EmailTemplate | undefined> {
  const [template] = await db
    .select()
    .from(emailTemplates)
    .where(eq(emailTemplates.userId, userId))
    .limit(1)
  return template
}

/** Saves the host's template, in place of the one they had. */
export async function saveEmailTemplate(
  userId: string,
  { subject, body }: Pick<EmailTemplate, 'subject' | 'body'>,
): Promise<EmailTemplate> {
  const [saved] = await db
    .insert(emailTemplates)
    .values({ userId, subject, body })
    .onConflictDoUpdate({
      target: emailTemplates.userId,
      set: { subject, body, updatedAt: new Date() },
    })
    .returning()
  return saved!
}

/** Deletes the host's template, so that their guests get the built-in email again. */
export async function deleteEmailTemplate(userId: string): Promise<void> {
  await db.delete(emailTemplates).where(eq(emailTemplates.userId, userId))
}
