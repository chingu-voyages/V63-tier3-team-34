export type EventStatus = 'Upcoming' | 'Ongoing' | 'Past'

export type InvitationResponse = 'Pending' | 'Accepted' | 'Declined'

export interface Attendee {
  id: number
  firstName: string
  lastName: string
  email: string
  status: InvitationResponse
  checkedInAt?: string | null
}

export interface Event {
  /** The event's id in the API (a UUID). */
  id: string
  title: string
  description?: string
  eventType?: string
  admissionPrice: number
  /** `null` when the host set no limit. */
  maxGuests: number | null
  date: string
  time: string
  location: string
  status: EventStatus
  image: string
  attendees?: Attendee[]
}
