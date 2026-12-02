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
  id: number
  title: string
  description?: string
  eventType?: string
  admissionPrice: number
  maxGuests: number
  date: string
  time: string
  location: string
  status: EventStatus
  image: string
  attendees?: Attendee[]
}
