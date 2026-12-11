import * as invitationsRepo from '../db/invitations-repo.js'
import type { InvitationWithEvent } from '../db/invitations-repo.js'
import type { Event, Invitation, User } from '../db/schema.js'
import { HttpError } from '../errors/http-error.js'
import { mailConfigured, mailer } from '../mail/index.js'
import { buildInvitationEmail, invitationLink } from '../mail/invitation-email.js'
import type {
  AnswerInvitationInput,
  InviteGuestsInput,
  SendInvitationInput,
} from '../schemas/invitations-schema.js'
import * as eventsService from './events-service.js'

/**
 * How many guests one host can email in any 24 hours. Anyone with a GitHub or Google account
 * can host an event, and the limit keeps one account from mailing strangers in bulk.
 */
export const MAX_EMAILS_PER_HOST_PER_DAY = 100
const DAY_MS = 24 * 60 * 60 * 1000

/** How long a guest is left alone after an email before the host can send it again. */
export const SEND_AGAIN_AFTER_MS = 60 * 1000

const invitationNotFound = (): HttpError => new HttpError(404, 'Invitation not found')

const emailsLeftToday = async (hostId: string): Promise<number> =>
  MAX_EMAILS_PER_HOST_PER_DAY -
  (await invitationsRepo.countInvitationsEmailedSince(hostId, new Date(Date.now() - DAY_MS)))

// Stands in for the email on a server that cannot send any: development, mostly.
function logLink(invitation: Invitation): void {
  console.log(
    `No email sent to ${invitation.email} (RESEND_API_KEY and MAIL_FROM are not set). Their link: ${invitationLink(invitation.token)}`,
  )
}

/**
 * Emails the guests their invitations and returns the invitations as they are afterwards:
 * `emailSentAt` is set on the ones that went out. Never throws. An invitation exists whether or
 * not its email could be sent, and the host can send it again later.
 */
async function emailNewInvitations(
  invitations: Invitation[],
  event: Event,
  host: User,
  timeZone: string | undefined,
): Promise<Invitation[]> {
  if (invitations.length === 0) return invitations
  if (!mailConfigured) {
    invitations.forEach(logLink)
    return invitations
  }

  try {
    const allowed = Math.max(0, await emailsLeftToday(host.id))
    const toEmail = invitations.slice(0, allowed)
    if (toEmail.length < invitations.length) {
      console.warn(
        `Host ${host.id} reached the limit of ${MAX_EMAILS_PER_HOST_PER_DAY} invitation emails in 24 hours: ${invitations.length - toEmail.length} not sent`,
      )
    }
    if (toEmail.length === 0) return invitations

    await mailer.send(
      toEmail.map((invitation) => buildInvitationEmail({ invitation, event, host, timeZone })),
    )
    const emailed = await invitationsRepo.markInvitationsEmailed(
      toEmail.map((invitation) => invitation.id),
      new Date(),
    )
    const byId = new Map(emailed.map((invitation) => [invitation.id, invitation]))
    return invitations.map((invitation) => byId.get(invitation.id) ?? invitation)
  } catch (err) {
    console.error(`Could not email the invitations to event ${event.id}`, err)
    return invitations
  }
}

// Every function that takes a userId is for the event's host only. The functions that take a
// token are for the guest: knowing the token is what proves who they are, so there is no login.

/**
 * Invites the guests and emails each new one their link. The email is sent before this
 * returns: on Cloud Run a server gets no CPU once it has answered, so nothing can be left for
 * afterwards. Guests who were already invited are not emailed again.
 */
export async function inviteGuests(
  eventId: string,
  host: User,
  { guests, timeZone }: InviteGuestsInput,
): Promise<{ invitations: Invitation[]; alreadyInvited: string[] }> {
  const event = await eventsService.getEventForHost(eventId, host.id)
  // Both are lower-cased. Nothing is invited when the host is on the list: the client leaves
  // them out, so this is a request that went wrong.
  if (guests.some((guest) => guest.email === host.email)) {
    throw new HttpError(400, 'You cannot invite yourself to your own event')
  }
  const created = await invitationsRepo.createInvitations(eventId, guests)
  const invitations = await emailNewInvitations(created, event, host, timeZone)

  const createdEmails = new Set(created.map((invitation) => invitation.email))
  const alreadyInvited = guests.map((guest) => guest.email).filter((e) => !createdEmails.has(e))
  return { invitations, alreadyInvited }
}

/** Emails one guest their invitation again. Unlike inviting, this fails when the email does. */
export async function sendInvitationEmail(
  eventId: string,
  invitationId: string,
  host: User,
  { timeZone }: SendInvitationInput,
): Promise<Invitation> {
  const event = await eventsService.getEventForHost(eventId, host.id)
  const invitation = await invitationsRepo.findInvitationById(eventId, invitationId)
  if (!invitation) throw invitationNotFound()

  if (invitation.status !== 'pending') {
    throw new HttpError(409, 'This guest has already answered')
  }
  if (!mailConfigured) {
    logLink(invitation)
    throw new HttpError(503, 'This server is not set up to send emails')
  }
  const sentAt = invitation.emailSentAt?.getTime()
  if (sentAt !== undefined && Date.now() - sentAt < SEND_AGAIN_AFTER_MS) {
    throw new HttpError(429, 'This guest was emailed a moment ago. Try again in a minute')
  }
  if ((await emailsLeftToday(host.id)) <= 0) {
    throw new HttpError(
      429,
      `You have reached the limit of ${MAX_EMAILS_PER_HOST_PER_DAY} invitation emails in 24 hours. Try again later`,
    )
  }

  try {
    await mailer.send([buildInvitationEmail({ invitation, event, host, timeZone })])
  } catch (err) {
    console.error(`Could not email invitation ${invitation.id}`, err)
    throw new HttpError(502, 'The email could not be sent. Try again later')
  }
  const [emailed] = await invitationsRepo.markInvitationsEmailed([invitation.id], new Date())
  // Uninvited while the email was on its way.
  if (!emailed) throw invitationNotFound()
  return emailed
}

export async function listInvitations(eventId: string, userId: string): Promise<Invitation[]> {
  await eventsService.getEventForHost(eventId, userId)
  return invitationsRepo.findInvitationsByEventId(eventId)
}

export async function removeInvitation(
  eventId: string,
  invitationId: string,
  userId: string,
): Promise<void> {
  await eventsService.getEventForHost(eventId, userId)
  const deleted = await invitationsRepo.deleteInvitation(eventId, invitationId)
  if (!deleted) throw invitationNotFound()
}

export async function getInvitationByToken(token: string): Promise<InvitationWithEvent> {
  const found = await invitationsRepo.findInvitationByToken(token)
  if (!found) throw invitationNotFound()
  return found
}

/**
 * A guest accepts or declines. They can change their answer as often as they like.
 *
 * `userId` is the account of a guest who is signed in while answering. The invitation is then
 * attached to that account, unless it already belongs to one: the first account stays. An
 * invitation to the email of a user is in that user's account from the start, so this is for a
 * guest who has their account under another email.
 */
export async function answerInvitation(
  token: string,
  { status, ...details }: AnswerInvitationInput,
  userId?: string,
): Promise<InvitationWithEvent> {
  const answered = await invitationsRepo.answerInvitationByToken(
    token,
    ({ invitation, event, otherAcceptedCount }) => {
      if (!event.rsvpEnabled) {
        throw new HttpError(409, 'This event is not taking responses')
      }
      // A guest who has already accepted keeps their spot, even if the limit was lowered since.
      const needsSpot = status === 'accepted' && invitation.status !== 'accepted'
      if (needsSpot && event.maxGuests !== null && otherAcceptedCount >= event.maxGuests) {
        throw new HttpError(409, 'This event is full')
      }
      const attach = userId && !invitation.userId ? { userId } : {}
      return { status, respondedAt: new Date(), ...details, ...attach }
    },
  )
  if (!answered) throw invitationNotFound()
  return answered
}
