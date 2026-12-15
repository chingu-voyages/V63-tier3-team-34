import type { Event, EventStatus } from '@/types/event'
import type { Registration, ReferralSource, RegistrationStatus } from '@/types/event'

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
  cost: number | null
  actualRevenue: number | null
  isPublic: boolean
  rsvpEnabled: boolean
  /** True for the sample events the server gives a new user: theirs, but not created by them. */
  isSample: boolean
  createdAt: string
  updatedAt: string
}

/** What `POST /api/events` accepts. `PATCH /api/events/:id` takes any part of it. */
export interface EventInput {
  title: string
  startsAt: string // ISO 8601 with a timezone
  endsAt?: string | null
  description?: string | null
  location?: string | null
  eventType?: string | null
  imageUrl?: string | null
  maxGuests?: number | null
  admissionPrice?: number | null
  cost?: number | null
  actualRevenue?: number | null
  isPublic?: boolean
  rsvpEnabled?: boolean
}

export interface EventInsight {
  title: string
  observation: string
  recommendation: string
  priority: 'high' | 'medium' | 'low'
}

export interface EventInsights {
  summary: string
  insights: EventInsight[]
}

/** A request the server refused. `messages` are ready to show to the user. */
export class ApiError extends Error {
  readonly status: number
  readonly messages: string[]

  constructor(status: number, messages: string[]) {
    super(messages.join('; '))
    this.name = 'ApiError'
    this.status = status
    this.messages = messages
  }
}

/** Turns an error response (`{ error, details? }`, see "Errors" in server/AGENTS.md) into an ApiError. */
export async function toApiError(response: Response): Promise<ApiError> {
  if (response.status === 401) {
    return new ApiError(401, ['You are signed out. Sign in again, then retry.'])
  }
  const body = (await response.json().catch(() => null)) as {
    error?: string
    details?: string[]
  } | null
  // Validation errors list each problem in `details`; other errors only have `error`.
  const messages = body?.details?.length ? body.details : body?.error ? [body.error] : []
  return new ApiError(
    response.status,
    messages.length > 0 ? messages : [`The server answered with an error (${response.status}).`],
  )
}

export const jsonRequest = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

/** Creates an event hosted by the signed-in user. Rejects with an ApiError when refused. */
export async function createEvent(input: EventInput): Promise<ApiEvent> {
  const response = await fetch('/api/events', jsonRequest('POST', input))
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as ApiEvent
}

/** Changes the given fields of an event. Rejects with an ApiError when refused. */
export async function updateEvent(id: string, input: Partial<EventInput>): Promise<ApiEvent> {
  const response = await fetch(`/api/events/${encodeURIComponent(id)}`, jsonRequest('PATCH', input))
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as ApiEvent
}

/**
 * Deletes an event and its guest list. An event that is already gone counts as deleted.
 * Rejects with an ApiError when refused.
 */
export async function deleteEvent(id: string): Promise<void> {
  const response = await fetch(`/api/events/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!response.ok && response.status !== 404) throw await toApiError(response)
}

/** The kinds of image file an event's picture can be. The server accepts the same four. */
export const EVENT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif']
export const MAX_EVENT_IMAGE_BYTES = 5 * 1024 * 1024

/**
 * Why a file cannot be an event's picture, or `null` when it can. Asked before uploading, so
 * the user hears about a wrong file when they pick it; the server checks again.
 */
export function eventImageProblem(file: Pick<File, 'type' | 'size'>): string | null {
  if (!EVENT_IMAGE_TYPES.includes(file.type)) {
    return 'Choose a JPEG, PNG, WebP or AVIF image.'
  }
  if (file.size > MAX_EVENT_IMAGE_BYTES) return 'Choose an image of 5 MB or smaller.'
  return null
}

/**
 * Uploads an image file and resolves to its URL, which is what an event stores as `imageUrl`.
 * Needs a signed-in user. Rejects with an ApiError when refused.
 */
export async function uploadEventImage(file: File): Promise<string> {
  // The file itself is the request body: no JSON and no form around it.
  const response = await fetch('/api/uploads', {
    method: 'POST',
    headers: { 'Content-Type': file.type },
    body: file,
  })
  if (!response.ok) throw await toApiError(response)
  return ((await response.json()) as { url: string }).url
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
  /** `false` for only the events the user created, leaving out the server's sample events. */
  isSample?: boolean
  /** Text the title must contain. */
  search?: string
}

/**
 * One page of all events, regardless of who hosts them.
 * The server handles ordering, paging, filtering and searching.
 */
export async function fetchAllEvents(query: EventListQuery): Promise<EventList> {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  })

  if (query.status) params.set('status', query.status)
  if (query.isSample !== undefined) params.set('isSample', String(query.isSample))
  if (query.search) params.set('search', query.search)

  const response = await fetch(`/api/events/all?${params.toString()}`)

  if (!response.ok) throw await toApiError(response)

  return (await response.json()) as EventList
}

/**
 * One page of the events the signed-in user hosts. The server does the ordering, the paging,
 * the status filter and the search. Rejects when the request fails.
 */
export async function fetchMyEvents(query: EventListQuery): Promise<EventList> {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  })
  params.set('isSample', String(query.isSample ?? false))
  if (query.status) params.set('status', query.status)
  if (query.isSample !== undefined) params.set('isSample', String(query.isSample))
  if (query.search) params.set('search', query.search)

  const response = await fetch(`/api/events?${params}`)
  if (!response.ok) throw await toApiError(response)
  return (await response.json()) as EventList
}

/**
 * One page of the events the signed-in user is going to: those where an invitation in their
 * account is accepted, whoever hosts them. Same ordering, paging, filter and search as above.
 */
export async function fetchAttendingEvents(query: EventListQuery): Promise<EventList> {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  })
  if (query.status) params.set('status', query.status)
  if (query.search) params.set('search', query.search)

  const response = await fetch(`/api/events/attending?${params}`)
  if (!response.ok) throw await toApiError(response)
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

/**
 * When an event ends, as it is shown next to its start: only the time when it ends on the day
 * it starts ("10:30 PM"), with the date otherwise ("Dec 06, 2026, 2:00 AM"). `null` for an event
 * without an end time. In the viewer's own timezone, like the start.
 */
export function formatEventEnd(event: Pick<ApiEvent, 'startsAt' | 'endsAt'>): string | null {
  if (!event.endsAt) return null
  const start = new Date(event.startsAt)
  const end = new Date(event.endsAt)
  const time = end.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (start.toDateString() === end.toDateString()) return time
  const date = end.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
  return `${date}, ${time}`
}

/** Turns an event from the API into the shape the dashboard components display. */
export function toDashboardEvent(event: ApiEvent, now = new Date()): Event {
  const start = new Date(event.startsAt)
  return {
    id: event.id,
    title: event.title,
    description: event.description ?? undefined,
    eventType: event.eventType ?? undefined,
    admissionPrice: event.admissionPrice,
    cost: event.cost,
    actualRevenue: event.actualRevenue,
    maxGuests: event.maxGuests,
    // In the viewer's own timezone, e.g. "Dec 05, 2026" and "7:00 PM".
    date: start.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
    time: start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
    location: event.location ?? '',
    status: eventStatus(event, now),
    image: event.imageUrl ?? FALLBACK_IMAGE,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    imageUrl: event.imageUrl,
    isPublic: event.isPublic,
    rsvpEnabled: event.rsvpEnabled,
    hostId: event.hostId,
  }
}

export async function createRegistration(
  eventId: string,
  input: {
    referralSource: ReferralSource
    referralOther?: string
  },
): Promise<Registration> {
  const response = await fetch(
    `/api/events/${encodeURIComponent(eventId)}/registrations`,
    jsonRequest('POST', input),
  )

  if (!response.ok) throw await toApiError(response)

  return (await response.json()) as Registration
}

export async function fetchMyRegistration(eventId: string): Promise<Registration | null> {
  const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/registrations/me`)

  if (!response.ok) throw await toApiError(response)

  return (await response.json()) as Registration | null
}

export async function fetchEventRegistrations(eventId: string): Promise<Registration[]> {
  const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/registrations`)

  if (!response.ok) throw await toApiError(response)

  return (await response.json()) as Registration[]
}

export async function updateRegistration(
  eventId: string,
  registrationId: string,
  status: Extract<RegistrationStatus, 'accepted' | 'declined'>,
): Promise<Registration> {
  const response = await fetch(
    `/api/events/${encodeURIComponent(eventId)}/registrations/${encodeURIComponent(registrationId)}`,
    jsonRequest('PATCH', { status }),
  )

  if (!response.ok) throw await toApiError(response)

  return (await response.json()) as Registration
}

/**
 * Generates AI-powered insights for an event.
 * Only the event organizer can request insights.
 */
export async function generateEventInsights(eventId: string): Promise<EventInsights> {
  const response = await fetch(`/api/events/${encodeURIComponent(eventId)}/insights`, {
    method: 'POST',
  })

  if (!response.ok) throw await toApiError(response)

  return (await response.json()) as EventInsights
}
