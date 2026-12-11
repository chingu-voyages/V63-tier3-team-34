import { and, asc, count, desc, eq, gt, ilike, inArray, lte, or, sql, type SQL } from 'drizzle-orm'
import type { EventStatus } from '../schemas/events-schema.js'
import { db } from './index.js'
import { events, invitations, type Event, type NewEvent } from './schema.js'

export type EventUpdate = Partial<
  Omit<NewEvent, 'id' | 'shareToken' | 'hostId' | 'createdAt' | 'updatedAt'>
>

export async function createEvent(data: NewEvent): Promise<Event> {
  const [event] = await db.insert(events).values(data).returning()
  return event!
}

export async function findEventById(id: string): Promise<Event | undefined> {
  const [event] = await db.select().from(events).where(eq(events.id, id)).limit(1)
  return event
}

export interface EventFilter {
  status?: EventStatus
  /** `false` for only the events the user created, `true` for only the seed's sample events. */
  isSample?: boolean
  /** Text the title must contain, in any case. */
  search?: string
}

export type EventStatusCounts = Record<EventStatus, number> & { all: number }

// An event without an end time is taken to last this long, so that it is "ongoing" for a while
// instead of "past" from the minute it starts. Keep in step with eventStatus() in the client.
export const OPEN_ENDED_EVENT_HOURS = 24

const endsAt = sql`coalesce(${events.endsAt}, ${events.startsAt} + make_interval(hours => ${OPEN_ENDED_EVENT_HOURS}))`

/** The events table stores times, not a status: this is what each status means at `now`. */
function statusCondition(status: EventStatus, now: Date): SQL {
  const moment = sql`${now.toISOString()}::timestamptz`
  if (status === 'upcoming') return gt(events.startsAt, now)
  if (status === 'past') return sql`${endsAt} <= ${moment}`
  return and(lte(events.startsAt, now), sql`${endsAt} > ${moment}`)!
}

// In a LIKE pattern % and _ are wildcards; a search for "50%" should find exactly that.
const escapeLike = (text: string): string => text.replace(/[\\%_]/g, '\\$&')

/**
 * One page of the events in `scope`, and how many of them match the filter in total.
 *
 * What is happening now or next comes first: ongoing and upcoming events in the order they
 * start, then past events from the most recent back. Plain date order would open the list on
 * the oldest past events and push a newly created one pages away.
 */
async function findEventsPage(
  scope: SQL,
  filter: EventFilter,
  page: { limit: number; offset: number },
  now: Date,
): Promise<{ events: Event[]; total: number }> {
  const where = and(
    scope,
    filter.status && statusCondition(filter.status, now),
    filter.isSample === undefined ? undefined : eq(events.isSample, filter.isSample),
    filter.search ? ilike(events.title, `%${escapeLike(filter.search)}%`) : undefined,
  )

  const isPast = statusCondition('past', now)
  const [rows, [matching]] = await Promise.all([
    db
      .select()
      .from(events)
      .where(where)
      .orderBy(
        // false sorts before true: events that are not over yet, then past ones.
        asc(isPast),
        // Among the first group, the soonest start first. Past events all get null here...
        asc(sql`case when ${isPast} then null else ${events.startsAt} end`),
        // ...so this decides their order: the most recent first.
        desc(events.startsAt),
        // The id settles the order of events that start at the same moment, so that an event
        // cannot show up on two pages or on none.
        asc(events.id),
      )
      .limit(page.limit)
      .offset(page.offset),
    db.select({ total: count() }).from(events).where(where),
  ])
  return { events: rows, total: matching?.total ?? 0 }
}

/** How many events in `scope` there are, in total and by status. */
async function countEventsInScope(scope: SQL, now: Date): Promise<EventStatusCounts> {
  const [row] = await db
    .select({
      all: count(),
      upcoming: sql<number>`count(*) filter (where ${statusCondition('upcoming', now)})::int`,
      ongoing: sql<number>`count(*) filter (where ${statusCondition('ongoing', now)})::int`,
      past: sql<number>`count(*) filter (where ${statusCondition('past', now)})::int`,
    })
    .from(events)
    .where(scope)
  return row ?? { all: 0, upcoming: 0, ongoing: 0, past: 0 }
}

/** One page of the events a user hosts: see `findEventsPage`. */
export async function findEventsPageByHostId(
  hostId: string,
  filter: EventFilter,
  page: { limit: number; offset: number },
  now: Date,
): Promise<{ events: Event[]; total: number }> {
  return findEventsPage(eq(events.hostId, hostId), filter, page, now)
}

/**
 * The events a user is going to: those where an invitation in their account is accepted. That
 * is an invitation they accepted, a registration the host accepted, or a host attending their
 * own event. An invitation is in the account with the invited email (invitations-repo.ts).
 */
const attendedBy = (userId: string): SQL =>
  inArray(
    events.id,
    db
      .select({ eventId: invitations.eventId })
      .from(invitations)
      .where(and(eq(invitations.userId, userId), eq(invitations.status, 'accepted'))),
  )

/** One page of the events a user is going to: see `attendedBy` and `findEventsPage`. */
export async function findAttendingEventsPage(
  userId: string,
  filter: EventFilter,
  page: { limit: number; offset: number },
  now: Date,
): Promise<{ events: Event[]; total: number }> {
  return findEventsPage(attendedBy(userId), filter, page, now)
}

/** How many events a user is going to, in total and by status. */
export async function countAttendingEventsByStatus(
  userId: string,
  now: Date,
): Promise<EventStatusCounts> {
  return countEventsInScope(attendedBy(userId), now)
}

/**
 * The events a user can see in the list of all events: the public ones, and their own. A
 * private event is for its invited guests only, who get to it through their invitation link.
 */
const visibleTo = (viewerId: string): SQL =>
  or(eq(events.isPublic, true), eq(events.hostId, viewerId))!

/**
 * One page of the events the viewer can see across all hosts: see `visibleTo`.
 */
export async function findAllEventsPage(
  viewerId: string,
  filter: EventFilter,
  page: { limit: number; offset: number },
  now: Date,
): Promise<{ events: Event[]; total: number }> {
  return findEventsPage(visibleTo(viewerId), filter, page, now)
}

/**
 * Counts the events the viewer can see across all hosts, as `findAllEventsPage` lists them.
 */
export async function countAllEventsByStatus(
  viewerId: string,
  now: Date,
): Promise<EventStatusCounts> {
  return countEventsInScope(visibleTo(viewerId), now)
}

/** How many events a user hosts, in total and by status. */
export async function countEventsByStatus(hostId: string, now: Date): Promise<EventStatusCounts> {
  return countEventsInScope(eq(events.hostId, hostId), now)
}

export async function findEventByShareToken(shareToken: string): Promise<Event | undefined> {
  const [event] = await db.select().from(events).where(eq(events.shareToken, shareToken)).limit(1)
  return event
}

export async function updateEvent(id: string, data: EventUpdate): Promise<Event | undefined> {
  const [event] = await db.update(events).set(data).where(eq(events.id, id)).returning()
  return event
}

export async function deleteEvent(id: string): Promise<boolean> {
  const deleted = await db.delete(events).where(eq(events.id, id)).returning({ id: events.id })
  return deleted.length > 0
}
