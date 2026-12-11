import * as emailTemplatesRepo from '../db/email-templates-repo.js'
import * as invitationsRepo from '../db/invitations-repo.js'
import type { InvitationWithEvent } from '../db/invitations-repo.js'
import type { EmailTemplate, Event, Invitation, User } from '../db/schema.js'
import { HttpError } from '../errors/http-error.js'
import { mailConfigured, mailer } from '../mail/index.js'
import { buildInvitationEmail, invitationLink } from '../mail/invitation-email.js'
import type {
  AnswerInvitationInput,
  InviteGuestsInput,
  SendInvitationInput,
} from '../schemas/invitations-schema.js'
import * as emailTemplatesService from './email-templates-service.js'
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

/**
 * An invitation as the host gets it: with the profile picture of the guest's account, when the
 * invited email is that of a user who has one.
 */
export type GuestListInvitation = Invitation & { avatarUrl: string | null }

async function withAvatars(invitations: Invitation[]): Promise<GuestListInvitation[]> {
  const avatarUrls = await invitationsRepo.findGuestAvatarUrls(invitations)
  return invitations.map((invitation) => ({
    ...invitation,
    avatarUrl: (invitation.userId && avatarUrls.get(invitation.userId)) || null,
  }))
}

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
  template: EmailTemplate | null,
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
      toEmail.map((invitation) =>
        buildInvitationEmail({ invitation, event, host, timeZone, template }),
      ),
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
 * Invites the guests and emails each new one their link, with the host's template if one is
 * given (`templateId`) and the built-in email otherwise. The email is sent before this
 * returns: on Cloud Run a server gets no CPU once it has answered, so nothing can be left for
 * afterwards. Guests who were already invited are not emailed again.
 */
export async function inviteGuests(
  eventId: string,
  host: User,
  { guests, timeZone, templateId }: InviteGuestsInput,
): Promise<{ invitations: GuestListInvitation[]; alreadyInvited: string[] }> {
  const event = await eventsService.getEventForHost(eventId, host.id)
  // Nobody is invited to an event that is over: there is nothing left to come to.
  if (eventsService.hasEnded(event)) throw eventsService.eventEnded()
  // Both are lower-cased. Nothing is invited when the host is on the list: the client leaves
  // them out, so this is a request that went wrong.
  if (guests.some((guest) => guest.email === host.email)) {
    throw new HttpError(400, 'You cannot invite yourself to your own event')
  }
  // The host's own email for these guests, when they picked one. Looked up before anyone is
  // invited: with a template that is not theirs, nothing happens.
  const template = templateId
    ? await emailTemplatesService.getEmailTemplate(templateId, host.id)
    : null
  const created = await invitationsRepo.createInvitations(eventId, guests, template?.id ?? null)
  const invitations = await withAvatars(
    await emailNewInvitations(created, event, host, timeZone, template),
  )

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
): Promise<GuestListInvitation> {
  const event = await eventsService.getEventForHost(eventId, host.id)
  const invitation = await invitationsRepo.findInvitationById(eventId, invitationId)
  if (!invitation) throw invitationNotFound()

  if (invitation.status !== 'pending') {
    throw new HttpError(409, 'This guest has already answered')
  }
  if (eventsService.hasEnded(event)) throw eventsService.eventEnded()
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
    // The same email as the first time: the template the guest was invited with.
    const template = invitation.templateId
      ? await emailTemplatesRepo.findEmailTemplate(invitation.templateId, host.id)
      : null
    await mailer.send([buildInvitationEmail({ invitation, event, host, timeZone, template })])
  } catch (err) {
    console.error(`Could not email invitation ${invitation.id}`, err)
    throw new HttpError(502, 'The email could not be sent. Try again later')
  }
  const [emailed] = await invitationsRepo.markInvitationsEmailed([invitation.id], new Date())
  // Uninvited while the email was on its way.
  if (!emailed) throw invitationNotFound()
  return (await withAvatars([emailed]))[0]!
}

export async function listInvitations(
  eventId: string,
  userId: string,
): Promise<GuestListInvitation[]> {
  await eventsService.getEventForHost(eventId, userId)
  return withAvatars(await invitationsRepo.findInvitationsByEventId(eventId))
}

/**
 * The host puts themselves on the guest list of their own event, as going. Nothing is emailed
 * and there is nothing to answer. They take a spot like any guest, so a full event refuses;
 * whether the event takes answers (`rsvpEnabled`) does not matter, since that is for guests.
 * Doing it twice changes nothing. Removing the invitation takes them off again.
 */
export async function attendOwnEvent(eventId: string, host: User): Promise<GuestListInvitation> {
  await eventsService.getEventForHost(eventId, host.id)
  const invitation = await invitationsRepo.acceptAsGuest(
    eventId,
    {
      email: host.email,
      firstName: host.firstName,
      lastName: host.lastName || null,
      userId: host.id,
    },
    ({ event, invitation: existing, otherAcceptedCount }) => {
      const needsSpot = existing?.status !== 'accepted'
      if (needsSpot && event.maxGuests !== null && otherAcceptedCount >= event.maxGuests) {
        throw new HttpError(409, 'This event is full')
      }
    },
  )
  // Deleted while this was on its way.
  if (!invitation) throw new HttpError(404, 'Event not found')
  return (await withAvatars([invitation]))[0]!
}

/**
 * The signed-in user's own invitation to an event, or null when they have none. Any user may
 * ask, for any event: it only ever tells them about themselves. It carries the token of their
 * link, which is theirs to have.
 */
export async function getMyInvitation(eventId: string, userId: string): Promise<Invitation | null> {
  await eventsService.getEventById(eventId)
  return (await invitationsRepo.findInvitationByEventAndUser(eventId, userId)) ?? null
}

/**
 * The host checks a guest in at the event, or out again. Only a guest who accepted can be
 * checked in. Checking in a guest who already is keeps the time they have.
 */
export async function setCheckedIn(
  eventId: string,
  invitationId: string,
  userId: string,
  checkedIn: boolean,
): Promise<GuestListInvitation> {
  await eventsService.getEventForHost(eventId, userId)
  const invitation = await invitationsRepo.findInvitationById(eventId, invitationId)
  if (!invitation) throw invitationNotFound()

  const notAccepted = (): HttpError =>
    new HttpError(409, 'Only a guest who accepted can be checked in')
  if (checkedIn && invitation.status !== 'accepted') throw notAccepted()
  // Already as asked: nothing to change, and a check-in keeps its time.
  if (checkedIn === (invitation.checkedInAt !== null)) return (await withAvatars([invitation]))[0]!

  const updated = await invitationsRepo.setInvitationCheckedIn(
    eventId,
    invitationId,
    checkedIn ? new Date() : null,
  )
  if (!updated) {
    // Changed since the read above: uninvited, or the guest took their yes back.
    throw (await invitationsRepo.findInvitationById(eventId, invitationId))
      ? notAccepted()
      : invitationNotFound()
  }
  return (await withAvatars([updated]))[0]!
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
 * A guest accepts or declines. They can change their answer as often as they like, until the
 * event is over: after that every answer is refused, a first one as much as a changed one.
 * Being signed in makes no difference: the answer is that of the invited guest, whoever sends it.
 */
export async function answerInvitation(
  token: string,
  { status, ...details }: AnswerInvitationInput,
): Promise<InvitationWithEvent> {
  const answered = await invitationsRepo.answerInvitationByToken(
    token,
    ({ invitation, event, otherAcceptedCount }) => {
      if (eventsService.hasEnded(event)) throw eventsService.eventEnded()
      if (!event.rsvpEnabled) {
        throw new HttpError(409, 'This event is not taking responses')
      }
      // A guest who has already accepted keeps their spot, even if the limit was lowered since.
      const needsSpot = status === 'accepted' && invitation.status !== 'accepted'
      if (needsSpot && event.maxGuests !== null && otherAcceptedCount >= event.maxGuests) {
        throw new HttpError(409, 'This event is full')
      }
      return {
        status,
        respondedAt: new Date(),
        ...details,
        // A guest who is not coming after all is not checked in either.
        ...(status === 'accepted' ? {} : { checkedInAt: null }),
      }
    },
  )
  if (!answered) throw invitationNotFound()
  return answered
}
