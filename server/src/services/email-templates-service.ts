import * as emailTemplatesRepo from '../db/email-templates-repo.js'
import type { EmailTemplate, User } from '../db/schema.js'
import { DEFAULT_INVITATION_TEMPLATE, placeholderNames } from '../mail/email-template.js'
import { buildInvitationEmail } from '../mail/invitation-email.js'
import type {
  EmailTemplateInput,
  PreviewEmailTemplateInput,
} from '../schemas/email-templates-schema.js'

/** What the Email Templates page needs: the host's template, and where to start without one. */
export interface InvitationTemplateState {
  /** The host's own template, or null while their guests get the built-in email. */
  template: Pick<EmailTemplate, 'subject' | 'body' | 'updatedAt'> | null
  default: { subject: string; body: string }
  placeholders: readonly string[]
}

const toState = (template: EmailTemplate | undefined): InvitationTemplateState => ({
  template: template
    ? { subject: template.subject, body: template.body, updatedAt: template.updatedAt }
    : null,
  default: DEFAULT_INVITATION_TEMPLATE,
  placeholders: placeholderNames,
})

export async function getInvitationTemplate(userId: string): Promise<InvitationTemplateState> {
  return toState(await emailTemplatesRepo.findEmailTemplate(userId))
}

export async function saveInvitationTemplate(
  userId: string,
  input: EmailTemplateInput,
): Promise<InvitationTemplateState> {
  return toState(await emailTemplatesRepo.saveEmailTemplate(userId, input))
}

/** Back to the built-in email. Doing it without a template changes nothing. */
export async function resetInvitationTemplate(userId: string): Promise<void> {
  await emailTemplatesRepo.deleteEmailTemplate(userId)
}

/** The guest and event of a preview: the template is the host's for all their events. */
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
