import type { EventInput } from '@/lib/events'
import type { Event } from '@/types/event'
import type { EventData } from './CreateEvent'

const twoDigits = (value: number): string => String(value).padStart(2, '0')

/**
 * The values the edit form starts with for an event. Date and time are in the viewer's own
 * timezone and in the format `<input type="date">` and `<input type="time">` need.
 */
export function toEventForm(event: Event): EventData {
  const start = new Date(event.startsAt)
  return {
    id: event.id,
    title: event.title,
    description: event.description ?? '',
    date: `${start.getFullYear()}-${twoDigits(start.getMonth() + 1)}-${twoDigits(start.getDate())}`,
    time: `${twoDigits(start.getHours())}:${twoDigits(start.getMinutes())}`,
    location: event.location,
    eventType: event.eventType ?? 'Other',
    // The event's own picture, not the stand-in shown when it has none.
    image: event.imageUrl ?? '',
    maxGuests: event.maxGuests,
    admissionPrice: event.admissionPrice,
    actualRevenue: event.actualRevenue ?? null,
    cost: event.cost ?? null,
    isPublic: event.isPublic,
    rsvpEnabled: event.rsvpEnabled,
  }
}

/**
 * What to send to the API for the values of the form. `original` is the event being edited,
 * left out when creating one.
 */
export function toEventInput(form: EventData, original?: Event): EventInput {
  // Date and time are what the user picked on their own clock; the API wants one moment in time.
  const start = new Date(`${form.date}T${form.time}`)
  const input: EventInput = {
    title: form.title,
    description: form.description,
    location: form.location,
    eventType: form.eventType,
    startsAt: start.toISOString(),
    imageUrl: form.image ?? '',
    maxGuests: form.maxGuests ?? null,
    admissionPrice: form.admissionPrice ?? null,
    actualRevenue: form.actualRevenue ?? null,
    cost: form.cost ?? null,
    isPublic: form.isPublic,
    rsvpEnabled: form.rsvpEnabled,
  }

  // The form has no end time. When the start of an event that has one is moved, the end moves
  // with it, so the event keeps its length and cannot end before it starts.
  if (original?.endsAt) {
    const moved = start.getTime() - new Date(original.startsAt).getTime()
    if (moved !== 0) {
      input.endsAt = new Date(new Date(original.endsAt).getTime() + moved).toISOString()
    }
  }
  return input
}
