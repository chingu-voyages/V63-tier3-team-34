export type EventStatus = 'Upcoming' | 'Ongoing' | 'Past'

export type InvitationResponse = 'Pending' | 'Accepted' | 'Declined'

export interface Attendee {
  id: string
  userId?: string | null
  firstName: string
  lastName: string
  email: string
  status: InvitationResponse
  checkedInAt?: string | null
  referralSource?: ReferralSource
  referralOther?: string
}

export type RegistrationStatus = 'open' | 'accepted' | 'declined'

export type ReferralSource = 'Email' | 'Social Media' | 'Referral' | 'Other' | 'Unknown'

export interface Registration {
  id: string
  eventId: string
  userId: string
  firstName: string
  lastName: string
  email: string
  referralSource: ReferralSource
  referralOther?: string | null
  status: RegistrationStatus
  createdAt: string
}

export interface Event {
  /** The event's id in the API (a UUID). */
  id: string
  title: string
  description?: string
  eventType?: string
  /** `null` when the host set no price, which is shown the same way as a free event. */
  admissionPrice: number | null
  actualRevenue?: number | null
  cost?: number | null
  /** `null` when the host set no limit. */
  maxGuests: number | null
  date: string
  time: string
  location: string
  status: EventStatus
  /** What to show as the event's picture: its own image, or a stand-in when it has none. */
  image: string
  attendees?: Attendee[]
  registrations?: Registration[]
  // The values below are kept as the API sent them, for filling in the edit form.
  /** ISO 8601 date-times. `date` and `time` above are `startsAt` formatted for display. */
  startsAt: string
  endsAt: string | null
  imageUrl: string | null
  isPublic: boolean
  rsvpEnabled: boolean
  hostId?: string | null
}
