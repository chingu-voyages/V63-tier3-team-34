import { aiConfigured, writer } from '../ai/index.js'
import { cleanInvitationMessage, invitationMessagePrompt } from '../ai/invitation-message.js'
import * as emailTemplatesRepo from '../db/email-templates-repo.js'
import type { EmailTemplate, User } from '../db/schema.js'
import { HttpError } from '../errors/http-error.js'
import {
  DEFAULT_INVITATION_TEMPLATE,
  FIRST_TEMPLATE_NAME,
  MAX_TEMPLATES_PER_HOST,
  placeholderNames,
} from '../mail/email-template.js'
import { buildInvitationEmail } from '../mail/invitation-email.js'
import type {
  CreateEmailTemplateInput,
  DraftEmailMessageInput,
  PreviewEmailTemplateInput,
  UpdateEmailTemplateInput,
} from '../schemas/email-templates-schema.js'

/** A template as the API returns it: without the id of its host, which is the caller. */
export type ApiEmailTemplate = Omit<EmailTemplate, 'userId'>

const toApi = ({ userId: _userId, ...template }: EmailTemplate): ApiEmailTemplate => template

const templateNotFound = (): HttpError => new HttpError(404, 'Email template not found')

/** What the Email Templates page needs: the host's templates, and where a new one starts. */
export interface EmailTemplateList {
  templates: ApiEmailTemplate[]
  default: { subject: string; body: string }
  placeholders: readonly string[]
  /** How many templates a host can have. */
  maxTemplates: number
  /** Whether the server can write a message with AI (`draftEmailMessage`). */
  aiEnabled: boolean
}

/**
 * The host's templates. A host who asks for the first time is given one to start with, the
 * default under the name "Default invitation": that way there is always something to pick when
 * inviting, and something to look at on the Email Templates page. It is theirs to change or
 * delete, and is not given again.
 */
export async function listEmailTemplates(user: User): Promise<EmailTemplateList> {
  if (!user.defaultTemplateGiven) {
    await emailTemplatesRepo.giveFirstEmailTemplate(user.id, {
      name: FIRST_TEMPLATE_NAME,
      ...DEFAULT_INVITATION_TEMPLATE,
    })
  }
  return {
    templates: (await emailTemplatesRepo.findEmailTemplates(user.id)).map(toApi),
    default: DEFAULT_INVITATION_TEMPLATE,
    placeholders: placeholderNames,
    maxTemplates: MAX_TEMPLATES_PER_HOST,
    aiEnabled: aiConfigured,
  }
}

/** One of the host's own templates. Someone else's is not found, like one that does not exist. */
export async function getEmailTemplate(id: string, userId: string): Promise<EmailTemplate> {
  const template = await emailTemplatesRepo.findEmailTemplate(id, userId)
  if (!template) throw templateNotFound()
  return template
}

export async function createEmailTemplate(
  userId: string,
  input: CreateEmailTemplateInput,
): Promise<ApiEmailTemplate> {
  if ((await emailTemplatesRepo.countEmailTemplates(userId)) >= MAX_TEMPLATES_PER_HOST) {
    throw new HttpError(
      409,
      `You can have at most ${MAX_TEMPLATES_PER_HOST} email templates. Delete one first`,
    )
  }
  return toApi(await emailTemplatesRepo.createEmailTemplate(userId, input))
}

export async function updateEmailTemplate(
  id: string,
  userId: string,
  input: UpdateEmailTemplateInput,
): Promise<ApiEmailTemplate> {
  // Zod leaves the fields that were not sent as undefined: only the others are changed.
  const fields = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  )
  const updated = await emailTemplatesRepo.updateEmailTemplate(id, userId, fields)
  if (!updated) throw templateNotFound()
  return toApi(updated)
}

export async function deleteEmailTemplate(id: string, userId: string): Promise<void> {
  if (!(await emailTemplatesRepo.deleteEmailTemplate(id, userId))) throw templateNotFound()
}

/**
 * How many messages one host can have the AI write in an hour. Each one costs money, and
 * anyone with a GitHub or Google account can ask.
 */
export const MAX_AI_DRAFTS_PER_HOUR = 30
const HOUR_MS = 60 * 60 * 1000
// When each host asked, in the last hour. Kept in memory: a restart forgets it, and each
// server counts for itself, which is close enough for what the limit is for.
const draftTimes = new Map<string, number[]>()

/** For tests: nobody has asked for anything yet. */
export const forgetAiDrafts = (): void => draftTimes.clear()

/**
 * Has the AI write the message of a template from what the host asks for. Nothing is saved:
 * the host looks at the message and decides. Only the request and the host's current message
 * go to the AI provider, nothing about the host themselves.
 */
export async function draftEmailMessage(
  userId: string,
  { prompt, currentBody }: DraftEmailMessageInput,
): Promise<{ body: string }> {
  if (!aiConfigured) throw new HttpError(503, 'This server is not set up to write with AI')

  const now = Date.now()
  const recent = (draftTimes.get(userId) ?? []).filter((time) => now - time < HOUR_MS)
  if (recent.length >= MAX_AI_DRAFTS_PER_HOUR) {
    throw new HttpError(
      429,
      `You have reached the limit of ${MAX_AI_DRAFTS_PER_HOUR} AI messages in an hour. Try again later`,
    )
  }
  draftTimes.set(userId, [...recent, now])

  let answer: string
  try {
    answer = await writer.write(invitationMessagePrompt(prompt, currentBody))
  } catch (err) {
    console.error('Could not have the AI write a message', err)
    throw new HttpError(502, 'The AI could not write a message. Try again later')
  }
  const body = cleanInvitationMessage(answer, currentBody)
  if (!body) throw new HttpError(502, 'The AI wrote nothing. Try again, or ask differently')
  return { body }
}

/** The guest and event of a preview: a template is for any of the host's events. */
export const PREVIEW_GUEST_NAME = 'Alex'
const PREVIEW_EVENT_TITLE = 'Your event'
const PREVIEW_EVENT_LOCATION = 'Where your event is'

/**
 * The email a guest would get with this template, for the host to look at before saving it.
 * Nothing is saved or sent. It is built by the same code as the real email, so it looks the
 * same; the event and the guest are made up.
 */
export function previewInvitationTemplate(
  host: User,
  { subject, body, timeZone }: PreviewEmailTemplateInput,
): { subject: string; html: string; text: string } {
  const startsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
  startsAt.setUTCHours(18, 0, 0, 0)
  const email = buildInvitationEmail({
    invitation: { email: 'guest@example.com', firstName: PREVIEW_GUEST_NAME, token: 'preview' },
    event: { title: PREVIEW_EVENT_TITLE, location: PREVIEW_EVENT_LOCATION, startsAt },
    host,
    timeZone,
    template: { subject, body },
    withoutLink: true,
  })
  return { subject: email.subject, html: email.html, text: email.text }
}
