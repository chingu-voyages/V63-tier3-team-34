import type { EventInput } from '@/lib/events'
import type { Event } from '@/types/event'
import type { EventData } from './CreateEvent'

const twoDigits = (value: number): string => String(value).padStart(2, '0')

/** A moment as `<input type="date">` and `<input type="time">` hold it, on the viewer's own clock. */
const dateOf = (moment: Date): string =>
  `${moment.getFullYear()}-${twoDigits(moment.getMonth() + 1)}-${twoDigits(moment.getDate())}`
const timeOf = (moment: Date): string =>
  `${twoDigits(moment.getHours())}:${twoDigits(moment.getMinutes())}`

/** Today as `<input type="date">` holds it: the earliest day a new event can start on. */
export const todayForInput = (now = new Date()): string => dateOf(now)

/**
 * When the form says the event ends, or `null` when it gives no end. An end time without an end
 * date is on the day the event starts. An end date without a time is no end: the form asks for
 * the time before it gets here.
 */
export function endOf(form: Pick<EventData, 'date' | 'endDate' | 'endTime'>): Date | null {
  if (!form.endTime) return null
  return new Date(`${form.endDate || form.date}T${form.endTime}`)
}

/**
 * The form after its start was changed from `before` to `after`: an end it has moves along, so
 * that the event keeps its length and does not end before it starts, as in a calendar. Nothing
 * moves while either start is incomplete, or when there is no end.
 */
export function moveEndWithStart<
  Form extends Pick<EventData, 'date' | 'time' | 'endDate' | 'endTime'>,
>(before: Form, after: Form): Form {
  const end = endOf(before)
  const moved =
    new Date(`${after.date}T${after.time}`).getTime() -
    new Date(`${before.date}T${before.time}`).getTime()
  if (!end || Number.isNaN(moved) || moved === 0) return after
  const movedEnd = new Date(end.getTime() + moved)
  return { ...after, endDate: dateOf(movedEnd), endTime: timeOf(movedEnd) }
}

/**
 * The values the edit form starts with for an event. Dates and times are in the viewer's own
 * timezone and in the format `<input type="date">` and `<input type="time">` need.
 */
export function toEventForm(event: Event): EventData {
  const start = new Date(event.startsAt)
  const end = event.endsAt ? new Date(event.endsAt) : null
  return {
    id: event.id,
    title: event.title,
    description: event.description ?? '',
    date: dateOf(start),
    time: timeOf(start),
    endDate: end ? dateOf(end) : '',
    endTime: end ? timeOf(end) : '',
    location: event.location,
    eventType: event.eventType ?? 'Other',
    // The event's own picture, not the stand-in shown when it has none.
    image: event.imageUrl ?? '',
    maxGuests: event.maxGuests,
    admissionPrice: event.admissionPrice,
    cost: event.cost ?? null,
    actualRevenue: event.actualRevenue ?? null,
    isPublic: event.isPublic,
    rsvpEnabled: event.rsvpEnabled,
  }
}

/**
 * What to send to the API for the values of the form. `original` is the event being edited,
 * left out when creating one.
 */
export function toEventInput(form: EventData, original?: Event): EventInput {
  // The form holds minutes, the event may hold seconds: a start or end that the form shows
  // unchanged is sent as the event has it, so that saving another field does not move it.
  const before = original ? toEventForm(original) : null
  // Date and time are what the user picked on their own clock; the API wants one moment in time.
  const startsAt =
    original && before?.date === form.date && before.time === form.time
      ? original.startsAt
      : new Date(`${form.date}T${form.time}`).toISOString()
  const end = endOf(form)
  const endsAt =
    original?.endsAt &&
    before?.endTime === form.endTime &&
    before?.endDate === (form.endDate || form.date)
      ? original.endsAt
      : (end?.toISOString() ?? null)

  return {
    title: form.title,
    description: form.description,
    location: form.location,
    eventType: form.eventType,
    startsAt,
    // null takes the end off an event that had one.
    endsAt,
    imageUrl: form.image ?? '',
    maxGuests: form.maxGuests ?? null,
    admissionPrice: form.admissionPrice ?? null,
    cost: form.cost,
    actualRevenue: form.actualRevenue,
    isPublic: form.isPublic,
    rsvpEnabled: form.rsvpEnabled,
  }
}
