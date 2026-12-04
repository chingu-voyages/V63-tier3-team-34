import type { Event, EventStatus } from '@/types/event'

/** An event as the API returns it (see "The event object" in server/AGENTS.md). */
export interface ApiEvent {
  id: string
  shareToken: string
  hostId: string | null
  title: string
  description: string | null
  location: string | null
  startsAt: string // ISO 8601, e.g. "2026-12-01T18:00:00.000Z"
  endsAt: string | null
  eventType: string | null
  imageUrl: string | null
  maxGuests: number | null
  admissionPrice: number | null
  isPublic: boolean
  rsvpEnabled: boolean
  createdAt: string
  updatedAt: string
}

/** The statuses `GET /api/events` can filter by. */
export type ApiEventStatus = 'upcoming' | 'ongoing' | 'past'

/** One page of the signed-in user's events, as `GET /api/events` returns it. */
export interface EventList {
  events: ApiEvent[]
  /** `total` and `totalPages` count the events that match the status and search. */
  pagination: { page: number; pageSize: number; total: number; totalPages: number }
  /** Counts of all the user's events, whatever the status and search are. */
  counts: { all: number; upcoming: number; ongoing: number; past: number }
}

export interface EventListQuery {
  page: number
  pageSize: number
  status?: ApiEventStatus
  /** Text the title must contain. */
  search?: string
}

/**
 * One page of the events the signed-in user hosts, earliest first. The server does the paging,
 * the status filter and the search. Rejects when the request fails.
 */
export async function fetchMyEvents(query: EventListQuery): Promise<EventList> {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  })
  if (query.status) params.set('status', query.status)
  if (query.search) params.set('search', query.search)

  const response = await fetch(`/api/events?${params}`)
  if (!response.ok) throw new Error(`GET /api/events responded ${response.status}`)
  return (await response.json()) as EventList
}

/**
 * One event by its id, fresh from the server. Resolves to `null` when no event has that id (any
 * more) and rejects when the request fails for another reason.
 */
export async function fetchEvent(id: string): Promise<ApiEvent | null> {
  const response = await fetch(`/api/events/${encodeURIComponent(id)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`GET /api/events/${id} responded ${response.status}`)
  return (await response.json()) as ApiEvent
}

// Shown for an event that has no picture of its own.
const FALLBACK_IMAGE = '/event_pic.avif'

// An event without an end time is taken to last this long. The server filters and counts by
// the same rule (OPEN_ENDED_EVENT_HOURS in server/src/db/events-repo.ts): keep the two in step.
const OPEN_ENDED_EVENT_HOURS = 24

/** The API returns times, not a status, so the status shown on an event is worked out here. */
export function eventStatus(event: Pick<ApiEvent, 'startsAt' | 'endsAt'>, now: Date): EventStatus {
  const start = new Date(event.startsAt)
  if (now < start) return 'Upcoming'
  const end = event.endsAt
    ? new Date(event.endsAt)
    : new Date(start.getTime() + OPEN_ENDED_EVENT_HOURS * 60 * 60 * 1000)
  return now < end ? 'Ongoing' : 'Past'
}

/** Turns an event from the API into the shape the dashboard components display. */
export function toDashboardEvent(event: ApiEvent, now = new Date()): Event {
  const start = new Date(event.startsAt)
  return {
    id: event.id,
    title: event.title,
    description: event.description ?? undefined,
    eventType: event.eventType ?? undefined,
    // No price set is shown the same way as a free event.
    admissionPrice: event.admissionPrice ?? 0,
    maxGuests: event.maxGuests,
    // In the viewer's own timezone, e.g. "Dec 05, 2026" and "7:00 PM".
    date: start.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
    time: start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
    location: event.location ?? '',
    status: eventStatus(event, now),
    image: event.imageUrl ?? FALLBACK_IMAGE,
  }
}
