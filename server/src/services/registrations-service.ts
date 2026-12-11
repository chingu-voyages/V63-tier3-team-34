import * as registrationsRepo from '../db/registrations-repo.js'
import * as eventsRepo from '../db/events-repo.js'
import * as invitationsRepo from '../db/invitations-repo.js'
import type { Event, Registration } from '../db/schema.js'
import * as eventsService from './events-service.js'
import { HttpError } from '../errors/http-error.js'
import type {
  CreateRegistrationInput,
  UpdateRegistrationInput,
} from '../schemas/registrations-schema.js'

const HOUR_MS = 60 * 60 * 1000

/** Whether the event is over: the same rule as the "past" status of the event lists. */
function hasEnded(event: Event, now: Date): boolean {
  const endsAt =
    event.endsAt ?? new Date(event.startsAt.getTime() + eventsRepo.OPEN_ENDED_EVENT_HOURS * HOUR_MS)
  return endsAt <= now
}

const registrationNotFound = (): HttpError => new HttpError(404, 'Registration not found')
const alreadyReviewed = (): HttpError =>
  new HttpError(409, 'This registration has already been reviewed')

/**
 * The signed-in user asks to attend an event. Only a public event that is not over takes
 * requests, and never from its own host (they use "You are attending" on the guest list) or
 * from someone who is invited already.
 */
export async function createRegistration(
  eventId: string,
  userId: string,
  input: CreateRegistrationInput,
) {
  const event = await eventsRepo.findEventById(eventId)

  if (!event) {
    throw new HttpError(404, 'Event not found')
  }

  if (!event.rsvpEnabled) {
    throw new HttpError(400, 'Registration is not enabled for this event')
  }

  if (event.hostId === userId) {
    throw new HttpError(400, 'You cannot register for your own event')
  }

  if (!event.isPublic) {
    throw new HttpError(403, 'Only public events take registrations')
  }

  if (hasEnded(event, new Date())) {
    throw new HttpError(409, 'This event has already ended')
  }

  // An invited guest answers their invitation instead: they are on the guest list already.
  if (await invitationsRepo.findInvitationByEventAndUser(eventId, userId)) {
    throw new HttpError(409, 'You are already invited to this event')
  }

  const existing = await registrationsRepo.findRegistrationByEventAndUser(eventId, userId)

  if (existing) {
    throw new HttpError(409, 'You have already registered for this event')
  }

  try {
    return await registrationsRepo.createRegistration({
      eventId,
      userId,
      referralSource: input.referralSource,
      referralOther: input.referralSource === 'Other' ? input.referralOther?.trim() || null : null,
    })
  } catch (error) {
    // The database constraint also protects against simultaneous duplicate requests.
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
      throw new HttpError(409, 'You have already registered for this event')
    }

    throw error
  }
}

export async function getMyRegistration(eventId: string, userId: string) {
  const event = await eventsRepo.findEventById(eventId)

  if (!event) {
    throw new HttpError(404, 'Event not found')
  }

  return registrationsRepo.findRegistrationByEventAndUser(eventId, userId)
}

export async function listRegistrations(eventId: string, hostId: string) {
  await eventsService.getEventForHost(eventId, hostId)

  return registrationsRepo.findRegistrationsByEventId(eventId)
}

/**
 * The host accepts or declines an open registration; a reviewed one cannot change. Accepting
 * puts the user on the guest list as going, and takes a spot like any guest: a full event
 * refuses. A user who was already invited and accepted keeps the spot they have.
 */
export async function updateRegistration(
  eventId: string,
  registrationId: string,
  hostId: string,
  input: UpdateRegistrationInput,
): Promise<Registration> {
  await eventsService.getEventForHost(eventId, hostId)

  const existing = await registrationsRepo.findRegistrationById(eventId, registrationId)

  if (!existing) {
    throw registrationNotFound()
  }

  if (existing.status !== 'open') {
    throw alreadyReviewed()
  }

  if (input.status === 'declined') {
    const declined = await registrationsRepo.declineOpenRegistration(eventId, registrationId)
    if (declined) return declined
    // Reviewed or removed since the read above.
    throw (await registrationsRepo.findRegistrationById(eventId, registrationId))
      ? alreadyReviewed()
      : registrationNotFound()
  }

  const accepted = await registrationsRepo.acceptRegistration(
    eventId,
    registrationId,
    ({ registration, event, invitation, otherAcceptedCount }) => {
      if (registration.status !== 'open') throw alreadyReviewed()
      const needsSpot = invitation?.status !== 'accepted'
      if (needsSpot && event.maxGuests !== null && otherAcceptedCount >= event.maxGuests) {
        throw new HttpError(409, 'This event is full')
      }
    },
  )

  if (!accepted) {
    throw registrationNotFound()
  }

  return accepted
}
