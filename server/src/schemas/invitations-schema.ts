import { z } from 'zod'
import { isTimeZone } from '../mail/invitation-email.js'
import { bodyError } from './events-schema.js'

export const MAX_GUESTS_PER_REQUEST = 100

/** Trimmed, at most 100 characters; null, '' and whitespace-only all become null. */
const name = (field: string) =>
  z
    .string({ error: `${field} must be a string` })
    .trim()
    .max(100, { error: `${field} must be at most 100 characters` })
    .transform((value) => value || null)
    .nullable()

/**
 * A phone number as people write it: digits with an optional leading +, spaces, dots, dashes
 * and brackets. Not checked against any country's format. null, '' and whitespace-only all
 * become null.
 */
const phone = z
  .string({ error: 'phone must be a string' })
  .trim()
  .max(30, { error: 'phone must be at most 30 characters' })
  .regex(/^(\+?[\d\s().-]*\d[\d\s().-]*)?$/, {
    error: 'phone must be a phone number, e.g. +1 555 010 0199',
  })
  .transform((value) => value || null)
  .nullable()

/** The zone the invitation email shows the event's date in. The host's browser knows it. */
export const timeZone = z
  .string({ error: 'timeZone must be a string' })
  .max(64, { error: 'timeZone must be an IANA time zone, e.g. America/New_York' })
  .refine(isTimeZone, { error: 'timeZone must be an IANA time zone, e.g. America/New_York' })

const guestsError = {
  error: `guests must be an array of 1 to ${MAX_GUESTS_PER_REQUEST} objects like { "email": "ada@example.com" }`,
}

const guest = z.object(
  {
    // Lower-cased so that it matches users.email and the same guest cannot be invited twice.
    email: z
      .string({ error: 'guests: every guest needs an email' })
      .trim()
      .toLowerCase()
      .pipe(z.email({ error: (issue) => `guests: "${issue.input}" is not a valid email address` })),
    firstName: name('firstName').optional(),
    lastName: name('lastName').optional(),
    phone: phone.optional(),
  },
  guestsError,
)

export const inviteGuestsSchema = z.object(
  {
    guests: z
      .array(guest, guestsError)
      .min(1, guestsError)
      .max(MAX_GUESTS_PER_REQUEST, guestsError)
      // The same email twice in one request counts once; the first entry wins.
      .transform((guests) =>
        guests.filter((g, i) => guests.findIndex((other) => other.email === g.email) === i),
      ),
    timeZone: timeZone.optional(),
    // One of the host's email templates, for the email these guests get. Left out or null:
    // the built-in email.
    templateId: z.uuid({ error: 'templateId must be a valid UUID' }).nullable().optional(),
  },
  bodyError,
)

/** Sending a guest's email again. The body may be left out altogether. */
export const sendInvitationSchema = z.object({ timeZone: timeZone.optional() }, bodyError)

/** The host checks a guest in (`true`) or out again (`false`). */
export const checkInSchema = z.object(
  { checkedIn: z.boolean({ error: 'checkedIn must be true or false' }) },
  bodyError,
)

export const eventInvitationParamsSchema = z.object({
  id: z.uuid({ error: 'id must be a valid UUID' }),
  invitationId: z.uuid({ error: 'invitationId must be a valid UUID' }),
})

export const invitationTokenParamsSchema = z.object({
  token: z.string().min(1),
})

/** A guest's answer. A name or phone that is left out keeps whatever the host entered. */
export const answerInvitationSchema = z.object(
  {
    status: z.enum(['accepted', 'declined'], { error: 'status must be accepted or declined' }),
    firstName: name('firstName').optional(),
    lastName: name('lastName').optional(),
    phone: phone.optional(),
  },
  bodyError,
)

export type SendInvitationInput = z.infer<typeof sendInvitationSchema>
export type InviteGuestsInput = z.infer<typeof inviteGuestsSchema>
export type AnswerInvitationInput = z.infer<typeof answerInvitationSchema>
