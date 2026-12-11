import { jsonRequest, toApiError } from './events'

/** A subject and a Markdown message, with placeholders such as {{name}}. */
export interface EmailTemplateInput {
  subject: string
  body: string
}

/** What GET /api/email-templates/invitation returns (see server/AGENTS.md). */
export interface InvitationTemplateState {
  /** The host's own template, or `null` while their guests get the built-in email. */
  template: (EmailTemplateInput & { updatedAt: string }) | null
  /** Where to start without a template of one's own. */
  default: EmailTemplateInput
  /** The names that can go in double braces, e.g. `name` for {{name}}. */
  placeholders: string[]
}

/** The email a guest would get, from POST /api/email-templates/invitation/preview. */
export interface EmailPreview {
  subject: string
  /** A whole email: show it in a sandboxed iframe. */
  html: string
  text: string
}

/** The longest subject and message the server takes. */
export const MAX_SUBJECT_LENGTH = 150
export const MAX_BODY_LENGTH = 5000

const url = '/api/email-templates/invitation'

const browserTimeZone = (): string | undefined => Intl.DateTimeFormat().resolvedOptions().timeZone

export async function fetchInvitationTemplate(): Promise<InvitationTemplateState> {
  const response = await fetch(url)
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as InvitationTemplateState
}

/** Saves the signed-in host's invitation email. Rejects with an ApiError when refused. */
export async function saveInvitationTemplate(
  input: EmailTemplateInput,
): Promise<InvitationTemplateState> {
  const response = await fetch(url, jsonRequest('PUT', input))
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as InvitationTemplateState
}

/** Deletes the host's template: their guests get the built-in email again. */
export async function resetInvitationTemplate(): Promise<void> {
  const response = await fetch(url, { method: 'DELETE' })
  if (!response.ok) throw await toApiError(response)
}

/** The email a guest would get with this template. Nothing is saved or sent. */
export async function previewInvitationTemplate(
  input: EmailTemplateInput,
  signal?: AbortSignal,
): Promise<EmailPreview> {
  const response = await fetch(`${url}/preview`, {
    ...jsonRequest('POST', { ...input, timeZone: browserTimeZone() }),
    signal,
  })
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as EmailPreview
}
