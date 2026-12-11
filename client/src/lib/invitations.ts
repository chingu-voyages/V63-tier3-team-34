import { jsonRequest, toApiError, type ApiEvent } from './events'

export type InvitationStatus = 'pending' | 'accepted' | 'declined'

/** An invitation as the API returns it (see "The invitation object" in server/AGENTS.md). */
export interface Invitation {
  id: string
  eventId: string
  email: string
  firstName: string | null
  lastName: string | null
  phone: string | null
  status: InvitationStatus
  /** The secret in the guest's personal link. Only the host and the guest ever see it. */
  token: string
  respondedAt: string | null
  /**
   * The account the invitation is in: the user with the invited email, or else the account a
   * guest was signed in to when they answered. `null` when there is neither.
   */
  userId: string | null
  /** When the invitation email last went out. `null` when none was sent. */
  emailSentAt: string | null
  createdAt: string
  updatedAt: string
}

/** A guest to invite. Only the email is needed. */
export interface GuestInput {
  email: string
  firstName?: string | null
  lastName?: string | null
  phone?: string | null
}

/** What the guest's page gets: the invitation and the event it is for. */
export interface InvitationWithEvent {
  invitation: Invitation
  event: ApiEvent
}

export interface InviteResult {
  /** The invitations that were created. One with `emailSentAt: null` was not emailed. */
  invitations: Invitation[]
  /** The emails that were skipped because they were invited before. */
  alreadyInvited: string[]
}

export interface InvitationAnswer {
  status: 'accepted' | 'declined'
  firstName?: string | null
  lastName?: string | null
  phone?: string | null
}

// The invitation email shows the event's date in this zone: the host's, as their browser has it.
const browserTimeZone = (): string | undefined => Intl.DateTimeFormat().resolvedOptions().timeZone

const invitationsUrl = (eventId: string): string =>
  `/api/events/${encodeURIComponent(eventId)}/invitations`

/** The guest's personal link, for the host to pass on when the email did not go out. */
export const invitationLink = (token: string): string =>
  `${window.location.origin}/rsvp/${encodeURIComponent(token)}`

/**
 * Invites guests to an event of the signed-in user. The server emails each new guest their
 * link. An email that fails is no error: look at `emailSentAt` of what comes back.
 */
export async function inviteGuests(eventId: string, guests: GuestInput[]): Promise<InviteResult> {
  const response = await fetch(
    invitationsUrl(eventId),
    jsonRequest('POST', { guests, timeZone: browserTimeZone() }),
  )
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as InviteResult
}

/** Everyone invited to an event of the signed-in user, oldest invitation first. */
export async function fetchEventInvitations(eventId: string): Promise<Invitation[]> {
  const response = await fetch(invitationsUrl(eventId))
  if (!response.ok) throw await toApiError(response)
  return ((await response.json()) as { invitations: Invitation[] }).invitations
}

/** Uninvites a guest: their link stops working. */
export async function removeInvitation(eventId: string, invitationId: string): Promise<void> {
  const response = await fetch(`${invitationsUrl(eventId)}/${encodeURIComponent(invitationId)}`, {
    method: 'DELETE',
  })
  // Already gone is what was asked for.
  if (!response.ok && response.status !== 404) throw await toApiError(response)
}

/** Emails a guest their invitation again. Rejects with an ApiError when it cannot be sent. */
export async function resendInvitationEmail(
  eventId: string,
  invitationId: string,
): Promise<Invitation> {
  const response = await fetch(
    `${invitationsUrl(eventId)}/${encodeURIComponent(invitationId)}/send`,
    jsonRequest('POST', { timeZone: browserTimeZone() }),
  )
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as Invitation
}

/**
 * The invitation behind a guest's link, or `null` when the link is not (or no longer) valid.
 * Needs no login.
 */
export async function fetchInvitation(token: string): Promise<InvitationWithEvent | null> {
  const response = await fetch(`/api/invitations/${encodeURIComponent(token)}`)
  if (response.status === 404) return null
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as InvitationWithEvent
}

/**
 * Accepts or declines for the guest who has this link. A guest who is signed in gets the
 * invitation attached to their account. Rejects with an ApiError whose message is for the guest
 * when the event is full or not taking responses.
 */
export async function answerInvitation(
  token: string,
  answer: InvitationAnswer,
): Promise<InvitationWithEvent> {
  const response = await fetch(
    `/api/invitations/${encodeURIComponent(token)}`,
    jsonRequest('PATCH', answer),
  )
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as InvitationWithEvent
}
