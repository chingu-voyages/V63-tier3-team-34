import type { NewEvent, NewInvitation } from './schema.js'

/** A sample event without its host, plus the guests to invite to it. */
export type SampleEvent = Omit<NewEvent, 'hostId'> & {
  guests: Omit<NewInvitation, 'eventId'>[]
}

interface Template {
  title: string
  description: string
  eventType: string
  location: string
  /** Days from the day of seeding to the start; negative is in the past. */
  startsInDays: number
  /** Time of day of the start, in UTC, as [hour, minute]. */
  at: [number, number]
  durationHours: number
  /** The photo's id on images.unsplash.com. */
  photo: string
  maxGuests: number
  admissionPrice: number
  isPublic?: boolean
  withGuests?: boolean
}

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

// The events the dashboard used to hard-code in client/src/components/dashboard/exampleEvents.tsx.
// Dates are offsets, not fixed days, so a fresh seed always has past, ongoing and upcoming events:
// the two that start yesterday and run for three days are the ongoing ones.
const templates: Template[] = [
  {
    title: 'Team Offsite',
    description: 'A day away from the office to plan the next quarter together.',
    eventType: 'Team Building',
    location: 'Riverside Conference Center',
    startsInDays: 6,
    at: [10, 0],
    durationHours: 6,
    photo: 'photo-1517457373958-b7bdd4587205',
    maxGuests: 25,
    admissionPrice: 0,
  },
  {
    title: 'Annual Holiday Gala',
    description: 'Dinner, awards and dancing to close out the year.',
    eventType: 'Social',
    location: 'Grand Ballroom',
    startsInDays: 23,
    at: [19, 0],
    durationHours: 4,
    photo: 'photo-1519167758481-83f550bb49b3',
    maxGuests: 30,
    admissionPrice: 50,
    withGuests: true,
  },
  {
    title: 'Product Launch',
    description: 'Three days of demos and talks for the new release.',
    eventType: 'Product Launch',
    location: 'Tech Hub',
    startsInDays: -1,
    at: [9, 0],
    durationHours: 72,
    photo: 'photo-1540575467063-178a50c2df87',
    maxGuests: 100,
    admissionPrice: 0,
    isPublic: true,
    withGuests: true,
  },
  {
    title: 'Community Meetup',
    description: 'An open evening for neighbours to meet and share what they are working on.',
    eventType: 'Networking',
    location: 'Downtown Community Center',
    startsInDays: 10,
    at: [18, 0],
    durationHours: 3,
    photo: 'photo-1511795409834-ef04bbd61622',
    maxGuests: 200,
    admissionPrice: 0,
    isPublic: true,
  },
  {
    title: 'Marketing Workshop',
    description: 'A hands-on afternoon on positioning and campaign planning.',
    eventType: 'Workshop',
    location: 'Innovation Building',
    startsInDays: 13,
    at: [13, 0],
    durationHours: 3,
    photo: 'photo-1552664730-d307ca884978',
    maxGuests: 20,
    admissionPrice: 15,
  },
  {
    title: 'Summer Networking Event',
    description: 'Drinks and introductions on the rooftop.',
    eventType: 'Networking',
    location: 'City Rooftop',
    startsInDays: -89,
    at: [17, 0],
    durationHours: 3,
    photo: 'photo-1511578314322-379afb476865',
    maxGuests: 75,
    admissionPrice: 0,
    withGuests: true,
  },
  {
    title: 'Design Team Meeting',
    description: 'Review of the current designs and what comes next.',
    eventType: 'Team Building',
    location: 'Creative Studio',
    startsInDays: 2,
    at: [11, 0],
    durationHours: 2,
    photo: 'photo-1521737711867-e3b97375f902',
    maxGuests: 25,
    admissionPrice: 0,
  },
  {
    title: 'Spring Gala',
    description: 'A formal evening with dinner and live music.',
    eventType: 'Social',
    location: 'Grand Ballroom',
    startsInDays: -186,
    at: [19, 0],
    durationHours: 4,
    photo: 'photo-1464366400600-7168b8af9bc3',
    maxGuests: 50,
    admissionPrice: 75,
  },
  {
    title: 'Tech Innovation Summit',
    description: 'Talks and panels on what is changing in software this year.',
    eventType: 'Conference',
    location: 'Convention Center',
    startsInDays: 18,
    at: [9, 0],
    durationHours: 8,
    photo: 'photo-1475721027785-f74eccf877e2',
    maxGuests: 120,
    admissionPrice: 0,
    isPublic: true,
    withGuests: true,
  },
  {
    title: 'Company Game Night',
    description: 'Board games, snacks and a quiz to end the week.',
    eventType: 'Social',
    location: 'The Entertainment Lounge',
    startsInDays: 28,
    at: [18, 30],
    durationHours: 3,
    photo: 'photo-1511882150382-421056c89033',
    maxGuests: 30,
    admissionPrice: 0,
  },
  {
    title: 'Leadership Conference',
    description: 'A full day of sessions for team leads and managers.',
    eventType: 'Conference',
    location: 'Business Convention Center',
    startsInDays: -115,
    at: [8, 0],
    durationHours: 9,
    photo: 'photo-1505373877841-8d25f7d46678',
    maxGuests: 40,
    admissionPrice: 20,
    withGuests: true,
  },
  {
    title: 'Holiday Volunteer Day',
    description: 'Packing and delivering gift boxes with a local charity.',
    eventType: 'Team Building',
    location: 'Helping Hands Center',
    startsInDays: 33,
    at: [9, 0],
    durationHours: 6,
    photo: 'photo-1531206715517-5c0ba140b2b8',
    maxGuests: 50,
    admissionPrice: 0,
    isPublic: true,
  },
  {
    title: 'Photography Workshop',
    description: 'A three-day course on light, composition and editing.',
    eventType: 'Workshop',
    location: 'Arts District Studio',
    startsInDays: -1,
    at: [14, 0],
    durationHours: 72,
    photo: 'photo-1452587925148-ce544e77e70d',
    maxGuests: 40,
    admissionPrice: 10,
  },
  {
    title: 'Customer Appreciation Dinner',
    description: 'An evening to thank the customers who have been with us longest.',
    eventType: 'Social',
    location: 'The Garden Restaurant',
    startsInDays: 36,
    at: [18, 0],
    durationHours: 3,
    photo: 'photo-1517248135467-4c7edcad34c4',
    maxGuests: 70,
    admissionPrice: 0,
    withGuests: true,
  },
  {
    title: 'Startup Pitch Competition',
    description: 'Ten early-stage teams pitch to a panel of investors.',
    eventType: 'Other',
    location: 'Innovation Hub',
    startsInDays: -61,
    at: [10, 0],
    durationHours: 5,
    photo: 'photo-1559223607-a43c990c692c',
    maxGuests: 50,
    admissionPrice: 5,
    isPublic: true,
  },
  {
    title: 'Winter Team Retreat',
    description: 'A weekend in the mountains for the whole team.',
    eventType: 'Team Building',
    location: 'Mountain View Resort',
    startsInDays: 64,
    at: [8, 0],
    durationHours: 56,
    photo: 'photo-1510798831971-661eb04b3739',
    maxGuests: 50,
    admissionPrice: 100,
  },
  {
    title: 'UX Design Showcase',
    description: 'Designers present recent work and the research behind it.',
    eventType: 'Conference',
    location: 'Design Innovation Center',
    startsInDays: 8,
    at: [15, 0],
    durationHours: 3,
    photo: 'photo-1531058020387-3be344556be6',
    maxGuests: 40,
    admissionPrice: 0,
  },
  {
    title: 'Charity Fundraiser',
    description: 'An auction and dinner in support of local schools.',
    eventType: 'Social',
    location: 'City Event Pavilion',
    startsInDays: -38,
    at: [17, 30],
    durationHours: 4,
    photo: 'photo-1507504031003-b417219a0fde',
    maxGuests: 200,
    admissionPrice: 0,
    isPublic: true,
  },
  {
    title: 'Developer Networking Night',
    description: 'Lightning talks followed by time to meet other developers.',
    eventType: 'Networking',
    location: 'Silicon Valley Tech Center',
    startsInDays: 16,
    at: [19, 0],
    durationHours: 3,
    photo: 'photo-1517245386807-bb43f82c33c4',
    maxGuests: 100,
    admissionPrice: 0,
    isPublic: true,
    withGuests: true,
  },
  {
    title: "New Year's Celebration",
    description: 'Music, food and a countdown to midnight.',
    eventType: 'Social',
    location: 'Downtown Event Hall',
    startsInDays: 49,
    at: [20, 0],
    durationHours: 5,
    photo: 'photo-1467810563316-b5476525c0f9',
    maxGuests: 100,
    admissionPrice: 20,
  },
]

// The same five people are invited to every event that has guests, as in the example data.
const guestTemplates = [
  { firstName: 'John', lastName: 'Smith', email: 'john.smith@example.com', status: 'accepted' },
  {
    firstName: 'Sarah',
    lastName: 'Johnson',
    email: 'sarah.johnson@example.com',
    status: 'accepted',
  },
  {
    firstName: 'Michael',
    lastName: 'Brown',
    email: 'michael.brown@example.com',
    status: 'pending',
  },
  { firstName: 'Emily', lastName: 'Davis', email: 'emily.davis@example.com', status: 'declined' },
  { firstName: 'David', lastName: 'Wilson', email: 'david.wilson@example.com', status: 'accepted' },
] as const

/** The sample events, dated relative to `now`. Ids and tokens are left to the database. */
export function buildSampleEvents(now: Date): SampleEvent[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())

  return templates.map((template) => {
    const { startsInDays, at, durationHours, photo, withGuests, ...fields } = template
    const [hour, minute] = at
    const startsAt = new Date(today + startsInDays * DAY_MS + hour * HOUR_MS + minute * 60_000)
    // Guests answered when they were invited: a week before the event, or just now if that
    // would be in the future.
    const respondedAt = new Date(Math.min(startsAt.getTime() - 7 * DAY_MS, now.getTime()))

    return {
      ...fields,
      isSample: true,
      startsAt,
      endsAt: new Date(startsAt.getTime() + durationHours * HOUR_MS),
      imageUrl: `https://images.unsplash.com/${photo}?w=600`,
      guests: withGuests
        ? guestTemplates.map((guest) => ({
            ...guest,
            respondedAt: guest.status === 'pending' ? null : respondedAt,
          }))
        : [],
    }
  })
}
