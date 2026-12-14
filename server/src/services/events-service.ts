import * as eventsRepo from '../db/events-repo.js'
import type { EventStatusCounts } from '../db/events-repo.js'
import type { Event } from '../db/schema.js'
import { HttpError } from '../errors/http-error.js'
import type {
  CreateEventInput,
  ListEventsQuery,
  UpdateEventInput,
} from '../schemas/events-schema.js'
import { removeEventImage } from './uploads-service.js'

export interface EventList {
  events: Event[]
  pagination: { page: number; pageSize: number; total: number; totalPages: number }
  /** Counts of all the user's events, whatever the status filter and search are. */
  counts: EventStatusCounts
}

const eventNotFound = (): HttpError => new HttpError(404, 'Event not found')

const HOUR_MS = 60 * 60 * 1000

/** Whether the event is over: the same rule as the "past" status of the event lists. */
export function hasEnded(event: Pick<Event, 'startsAt' | 'endsAt'>, now = new Date()): boolean {
  const endsAt =
    event.endsAt ?? new Date(event.startsAt.getTime() + eventsRepo.OPEN_ENDED_EVENT_HOURS * HOUR_MS)
  return endsAt <= now
}

/** What a request gets that invites to, or answers for, an event that is over. */
export const eventEnded = (): HttpError => new HttpError(409, 'This event has already ended')

/** An event cannot be put in the past: neither a new one, nor one whose start is moved. */
const startsInThePast = (): HttpError =>
  new HttpError(400, 'Validation failed', ['startsAt must be in the future'])

export async function createEvent(input: CreateEventInput, hostId: string): Promise<Event> {
  if (input.startsAt < new Date()) throw startsInThePast()
  return eventsRepo.createEvent({ ...input, hostId })
}

/**
 * One page of the events the user hosts. Events they are only invited to are not included.
 * A page past the last one is not an error: it has no events.
 */
export async function listEventsForHost(
  userId: string,
  { page, pageSize, status, isSample, search }: ListEventsQuery,
): Promise<EventList> {
  // One `now` for both queries, so the list and the counts agree on each event's status.
  const now = new Date()
  const [{ events, total }, counts] = await Promise.all([
    eventsRepo.findEventsPageByHostId(
      userId,
      { status, isSample, search },
      { limit: pageSize, offset: (page - 1) * pageSize },
      now,
    ),
    eventsRepo.countEventsByStatus(userId, now),
  ])
  return {
    events,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    counts,
  }
}

/**
 * One page of the events the viewer can see across all hosts: public events and their own.
 * Private events of other hosts are left out; their guests are invited by email.
 */
export async function listAllEvents(
  viewerId: string,
  { page, pageSize, status, isSample, search }: ListEventsQuery,
): Promise<EventList> {
  const now = new Date()

  const [{ events, total }, counts] = await Promise.all([
    eventsRepo.findAllEventsPage(
      viewerId,
      { status, isSample, search },
      { limit: pageSize, offset: (page - 1) * pageSize },
      now,
    ),
    eventsRepo.countAllEventsByStatus(viewerId, now),
  ])

  return {
    events,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
    counts,
  }
}

/**
 * One page of the events the user is going to: an invitation in their account is accepted,
 * whoever hosts the event. Private events are in it too: the user is one of their guests.
 */
export async function listAttendingEvents(
  userId: string,
  { page, pageSize, status, isSample, search }: ListEventsQuery,
): Promise<EventList> {
  const now = new Date()
  const [{ events, total }, counts] = await Promise.all([
    eventsRepo.findAttendingEventsPage(
      userId,
      { status, isSample, search },
      { limit: pageSize, offset: (page - 1) * pageSize },
      now,
    ),
    eventsRepo.countAttendingEventsByStatus(userId, now),
  ])
  return {
    events,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    counts,
  }
}

export async function getEventById(id: string): Promise<Event> {
  const event = await eventsRepo.findEventById(id)
  if (!event) throw eventNotFound()
  return event
}

export async function getEventByShareToken(shareToken: string): Promise<Event> {
  const event = await eventsRepo.findEventByShareToken(shareToken)
  if (!event) throw eventNotFound()
  return event
}

/**
 * The event, for a request that only its host may make. Events created before logins existed
 * have no host, so nobody passes this check for them.
 */
export async function getEventForHost(id: string, userId: string): Promise<Event> {
  const event = await getEventById(id)
  if (event.hostId !== userId) {
    throw new HttpError(403, 'Only the host of this event can do that')
  }
  return event
}

export async function updateEvent(
  id: string,
  input: UpdateEventInput,
  userId: string,
): Promise<Event> {
  const existing = await getEventForHost(id, userId)

  // The update may carry only one of the two dates, so compare against what is stored.
  const startsAt = input.startsAt ?? existing.startsAt
  const endsAt = input.endsAt === undefined ? existing.endsAt : input.endsAt
  if (endsAt && endsAt < startsAt) {
    throw new HttpError(400, 'Validation failed', ['endsAt must be after startsAt'])
  }
  // Only a start that is moved: an event that has started can still have its other fields
  // changed, with the start it has.
  if (
    input.startsAt &&
    input.startsAt.getTime() !== existing.startsAt.getTime() &&
    input.startsAt < new Date()
  ) {
    throw startsInThePast()
  }

  const { cost, actualRevenue, ...otherFields } = input

  const updateInput: Parameters<typeof eventsRepo.updateEvent>[1] = {
    ...otherFields,

    ...(cost !== undefined && {
      cost: cost === null ? null : String(cost),
    }),

    ...(actualRevenue !== undefined && {
      actualRevenue: actualRevenue === null ? null : String(actualRevenue),
    }),
  }

  const event = await eventsRepo.updateEvent(id, updateInput)
  // Deleted between the read above and the update.
  if (!event) throw eventNotFound()
  // The picture was replaced or taken off: the uploaded file of the old one is not shown any more.
  if (event.imageUrl !== existing.imageUrl) await removeEventImage(existing.imageUrl, userId)
  return event
}

export async function deleteEvent(id: string, userId: string): Promise<void> {
  const existing = await getEventForHost(id, userId)
  const deleted = await eventsRepo.deleteEvent(id)
  if (!deleted) throw eventNotFound()
  await removeEventImage(existing.imageUrl, userId)
}
