import { z } from 'zod'
import {
  MAX_BODY_LENGTH,
  MAX_SUBJECT_LENGTH,
  placeholderNames,
  unknownPlaceholders,
} from '../mail/email-template.js'
import { bodyError } from './events-schema.js'
import { timeZone } from './invitations-schema.js'

const available = placeholderNames.map((name) => `{{${name}}}`).join(', ')

/** Refuses a placeholder that would go out as it was typed, such as {{date}} or a typo. */
const knownPlaceholders = (field: string) => (text: string, ctx: z.RefinementCtx) => {
  for (const name of unknownPlaceholders(text)) {
    ctx.addIssue({
      code: 'custom',
      message: `${field}: {{${name}}} is not a placeholder. You can use ${available}`,
    })
  }
}

const subject = z
  .string({ error: 'subject must be a string' })
  .trim()
  .min(1, { error: 'subject must not be empty' })
  .max(MAX_SUBJECT_LENGTH, { error: `subject must be at most ${MAX_SUBJECT_LENGTH} characters` })
  .superRefine(knownPlaceholders('subject'))

const body = z
  .string({ error: 'body must be a string' })
  .trim()
  .min(1, { error: 'body must not be empty' })
  .max(MAX_BODY_LENGTH, { error: `body must be at most ${MAX_BODY_LENGTH} characters` })
  .superRefine(knownPlaceholders('body'))

export const emailTemplateSchema = z.object({ subject, body }, bodyError)

/** A template to see as a guest would, before it is saved. */
export const previewEmailTemplateSchema = z.object(
  { subject, body, timeZone: timeZone.optional() },
  bodyError,
)

export type EmailTemplateInput = z.infer<typeof emailTemplateSchema>
export type PreviewEmailTemplateInput = z.infer<typeof previewEmailTemplateSchema>
