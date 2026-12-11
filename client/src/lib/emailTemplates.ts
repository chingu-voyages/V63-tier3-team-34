import { jsonRequest, toApiError } from './events'

/** A subject and a Markdown message, with placeholders such as {{name}}. */
export interface EmailContent {
  subject: string
  body: string
}

/** What a host writes: the email, and a name to tell their templates apart. */
export interface EmailTemplateInput extends EmailContent {
  name: string
}

/** A template as the API returns it (see "GET /api/email-templates" in server/AGENTS.md). */
export interface EmailTemplate extends EmailTemplateInput {
  id: string
  createdAt: string
  updatedAt: string
}

/** What GET /api/email-templates returns. */
export interface EmailTemplateList {
  /** The host's templates, by name. */
  templates: EmailTemplate[]
  /** Where a new template starts. */
  default: EmailContent
  /** The names that can go in double braces, e.g. `name` for {{name}}. */
  placeholders: string[]
  /** How many templates a host can have. */
  maxTemplates: number
  /** Whether the server can write a message with AI (`draftEmailMessage`). */
  aiEnabled: boolean
}

/** The email a guest would get, from POST /api/email-templates/preview. */
export interface EmailPreview {
  subject: string
  /** A whole email: show it in a sandboxed iframe. */
  html: string
  text: string
}

/** The longest name, subject and message the server takes. */
export const MAX_NAME_LENGTH = 60
export const MAX_SUBJECT_LENGTH = 150
export const MAX_BODY_LENGTH = 5000
/** The longest request the AI takes. */
export const MAX_PROMPT_LENGTH = 1000

const url = '/api/email-templates'
const templateUrl = (id: string): string => `${url}/${encodeURIComponent(id)}`

const browserTimeZone = (): string | undefined => Intl.DateTimeFormat().resolvedOptions().timeZone

/** The signed-in host's templates. Rejects with an ApiError when refused. */
export async function fetchEmailTemplates(): Promise<EmailTemplateList> {
  const response = await fetch(url)
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as EmailTemplateList
}

export async function createEmailTemplate(input: EmailTemplateInput): Promise<EmailTemplate> {
  const response = await fetch(url, jsonRequest('POST', input))
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as EmailTemplate
}

/** Changes the given fields of a template. */
export async function updateEmailTemplate(
  id: string,
  input: Partial<EmailTemplateInput>,
): Promise<EmailTemplate> {
  const response = await fetch(templateUrl(id), jsonRequest('PATCH', input))
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as EmailTemplate
}

/** Deletes a template. One that is already gone counts as deleted. */
export async function deleteEmailTemplate(id: string): Promise<void> {
  const response = await fetch(templateUrl(id), { method: 'DELETE' })
  if (!response.ok && response.status !== 404) throw await toApiError(response)
}

/** The email a guest would get with this subject and message. Nothing is saved or sent. */
export async function previewEmailTemplate(
  input: EmailContent,
  signal?: AbortSignal,
): Promise<EmailPreview> {
  const response = await fetch(`${url}/preview`, {
    ...jsonRequest('POST', { ...input, timeZone: browserTimeZone() }),
    signal,
  })
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as EmailPreview
}

/**
 * Has the AI write a message from what the host asks for. `currentBody` is the message they
 * have now, for requests like "make it shorter". Nothing is saved. Takes a few seconds.
 */
export async function draftEmailMessage(input: {
  prompt: string
  currentBody?: string
}): Promise<{ body: string }> {
  const { prompt, currentBody } = input
  const response = await fetch(
    `${url}/draft`,
    jsonRequest('POST', { prompt, ...(currentBody?.trim() ? { currentBody } : {}) }),
  )
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as { body: string }
}

// Which email the host last invited guests with, so that the next invitation starts with it.
const LAST_TEMPLATE_KEY = 'invitation-email-template'

/** The id of the template the host last invited with, or null for the standard email. */
export function readLastTemplateId(): string | null {
  try {
    return window.localStorage.getItem(LAST_TEMPLATE_KEY)
  } catch {
    return null
  }
}

export function rememberLastTemplateId(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(LAST_TEMPLATE_KEY, id)
    else window.localStorage.removeItem(LAST_TEMPLATE_KEY)
  } catch {
    // Storage is off (private browsing): the next invitation starts with the standard email.
  }
}
