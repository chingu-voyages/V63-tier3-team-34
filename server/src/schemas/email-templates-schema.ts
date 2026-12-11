import { z } from 'zod'
import {
  MAX_BODY_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PROMPT_LENGTH,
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

const name = z
  .string({ error: 'name must be a string' })
  .trim()
  .min(1, { error: 'name must not be empty' })
  .max(MAX_NAME_LENGTH, { error: `name must be at most ${MAX_NAME_LENGTH} characters` })

export const createEmailTemplateSchema = z.object({ name, subject, body }, bodyError)

/** Any of the fields; the ones left out stay as they are. */
export const updateEmailTemplateSchema = z
  .object({ name: name.optional(), subject: subject.optional(), body: body.optional() }, bodyError)
  .refine((fields) => Object.values(fields).some((value) => value !== undefined), {
    error: 'Send at least one of name, subject and body',
  })

export const emailTemplateParamsSchema = z.object({
  templateId: z.uuid({ error: 'templateId must be a valid UUID' }),
})

/** A template to see as a guest would, before it is saved. */
export const previewEmailTemplateSchema = z.object(
  { subject, body, timeZone: timeZone.optional() },
  bodyError,
)

/** What the host asks the AI to write, and the message they have now, to change it. */
export const draftEmailMessageSchema = z.object(
  {
    prompt: z
      .string({ error: 'prompt must be a string' })
      .trim()
      .min(1, { error: 'prompt must not be empty' })
      .max(MAX_PROMPT_LENGTH, { error: `prompt must be at most ${MAX_PROMPT_LENGTH} characters` }),
    currentBody: z
      .string({ error: 'currentBody must be a string' })
      .max(MAX_BODY_LENGTH, { error: `currentBody must be at most ${MAX_BODY_LENGTH} characters` })
      .optional(),
  },
  bodyError,
)

export type DraftEmailMessageInput = z.infer<typeof draftEmailMessageSchema>
export type CreateEmailTemplateInput = z.infer<typeof createEmailTemplateSchema>
export type UpdateEmailTemplateInput = z.infer<typeof updateEmailTemplateSchema>
export type PreviewEmailTemplateInput = z.infer<typeof previewEmailTemplateSchema>
