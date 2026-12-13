import * as registrationsRepo from '../db/registrations-repo.js'
import * as eventsRepo from '../db/events-repo.js'
import * as eventsService from './events-service.js'
import { HttpError } from '../errors/http-error.js'
import type {
  CreateRegistrationInput,
  UpdateRegistrationInput,
} from '../schemas/registrations-schema.js'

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

export async function updateRegistration(
  eventId: string,
  registrationId: string,
  hostId: string,
  input: UpdateRegistrationInput,
) {
  await eventsService.getEventForHost(eventId, hostId)

  const existing = await registrationsRepo.findRegistrationById(eventId, registrationId)

  if (!existing) {
    throw new HttpError(404, 'Registration not found')
  }

  if (existing.status !== 'open') {
    throw new HttpError(409, 'This registration has already been reviewed')
  }

  const updated = await registrationsRepo.updateRegistrationStatus(
    eventId,
    registrationId,
    input.status,
  )

  if (!updated) {
    throw new HttpError(409, 'This registration has already been reviewed')
  }

  return updated
}
