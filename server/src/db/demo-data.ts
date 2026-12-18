import { createHash } from 'node:crypto'
import type {
  NewEvent,
  NewInvitation,
  NewRegistration,
  NewUser,
  ReferralSource,
  RegistrationStatus,
} from './schema.js'

// The demo data that `npm run db:seed-demo` (seed-demo.ts) puts in a database: public events,
// their RSVPs and guests, and email templates. It differs from the sample events
// (sample-events.ts), which are a private copy for each user in development.

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/**
 * An id that is the same on every run, so that the script finds exactly the rows it made before
 * and never touches another. A version 8 UUID: the API refuses ids that are not valid UUIDs.
 */
export function demoId(key: string): string {
  const hex = createHash('sha256').update(`events-ai-demo:${key}`).digest('hex')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-')
}

// example.com is reserved: nobody can own these addresses, so nobody can log in as these people.
const firstNames = [
  'Aiden',
  'Bianca',
  'Caleb',
  'Dalia',
  'Elias',
  'Freya',
  'Gabriel',
  'Hana',
  'Ibrahim',
  'Jasmine',
  'Kai',
  'Layla',
  'Marcus',
  'Naomi',
  'Oscar',
  'Paloma',
  'Quinn',
  'Rosa',
  'Stefan',
  'Talia',
  'Umar',
  'Valentina',
  'Wyatt',
  'Ximena',
  'Yusuf',
  'Zara',
  'Anders',
  'Camille',
  'Dmitri',
  'Esme',
  'Felix',
  'Giulia',
  'Hugo',
  'Ingrid',
  'Jonas',
  'Keiko',
  'Leon',
  'Maya',
  'Nico',
  'Olivia',
]
const lastNames = [
  'Adams',
  'Bennett',
  'Castillo',
  'Diaz',
  'Evans',
  'Fischer',
  'Gupta',
  'Hoffman',
  'Ito',
  'Jensen',
  'Khan',
  'Lopez',
  'Mendoza',
  'Nguyen',
  'Ortiz',
  'Park',
  'Quintero',
  'Reyes',
  'Sato',
  'Turner',
  'Usman',
  'Vargas',
  'Wright',
  'Xu',
  'Young',
  'Zhang',
  'Andersson',
  'Bianchi',
  'Cohen',
  'Dlamini',
  'Eriksen',
  'Fofana',
  'Greene',
  'Horvat',
  'Ivanov',
  'Jung',
  'Kowalski',
  'Lindqvist',
  'Moreau',
  'Nakamura',
]
// 132 more names: every first name with three or four last names, none of them twice.
const generatedNames = Array.from({ length: 132 }, (_, i) => {
  const row = Math.floor(i / firstNames.length)
  return `${firstNames[i % firstNames.length]!} ${lastNames[(i + row * 7) % lastNames.length]!}`
})

const people = [
  'Ava Chen',
  'Liam Patel',
  'Noah Garcia',
  'Mia Thompson',
  'Ethan Brooks',
  'Sofia Rossi',
  'Lucas Meyer',
  'Amara Okafor',
  'Oliver Hughes',
  'Priya Nair',
  'Mateo Alvarez',
  'Hannah Schmidt',
  'Daniel Kim',
  'Zoe Martin',
  'Omar Haddad',
  'Grace Sullivan',
  'Yuki Tanaka',
  'Isla Campbell',
  'Samuel Osei',
  'Chloe Dubois',
  'Ravi Menon',
  'Elena Popova',
  'Jack Murphy',
  'Leila Farouk',
  'Tomas Novak',
  'Ruby Walker',
  'Andre Silva',
  'Nina Larsen',
  ...generatedNames,
].map((name) => {
  const [firstName, lastName] = name.split(' ') as [string, string]
  const email = `${firstName}.${lastName}@demo.example.com`.toLowerCase()
  return { id: demoId(`user:${email}`), email, firstName, lastName }
})

/** A number generator that gives the same numbers for the same key, from 0 up to 1. */
function randomFor(key: string): () => number {
  let state = createHash('sha256').update(key).digest().readUInt32LE(0)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface EventTemplate {
  title: string
  description: string
  eventType: string
  location: string
  /** Days from the day of seeding to the start; negative is in the past. */
  startsInDays: number
  /** The hour of the start, in UTC. */
  hour: number
  durationHours: number
  /** The photo's id on images.unsplash.com. */
  photo: string
  maxGuests: number
  admissionPrice: number
  /** Hosted by the account given to the script, instead of by one of the made-up people. */
  mine?: boolean
}

const handwrittenEvents: EventTemplate[] = [
  // Past
  {
    title: 'Open Source Contributor Day',
    description:
      'Pick an issue, pair up with a maintainer and ship your first pull request. Lunch included.',
    eventType: 'Workshop',
    location: 'Capital Factory, Austin, TX',
    startsInDays: -12,
    hour: 16,
    durationHours: 7,
    photo: 'photo-1517245386807-bb43f82c33c4',
    maxGuests: 40,
    admissionPrice: 10,
    mine: true,
  },
  {
    title: 'Harvest Supper Club',
    description:
      'One long table, five seasonal courses and a room full of people you have not met.',
    eventType: 'Social',
    location: 'The Foundry, Long Island City, NY',
    startsInDays: -27,
    hour: 23,
    durationHours: 4,
    photo: 'photo-1517248135467-4c7edcad34c4',
    maxGuests: 24,
    admissionPrice: 65,
    mine: true,
  },
  {
    title: 'Founders Pitch Night',
    description: 'Eight early-stage teams, five minutes each, and honest feedback from investors.',
    eventType: 'Networking',
    location: 'Galvanize, San Francisco, CA',
    startsInDays: -41,
    hour: 1,
    durationHours: 3,
    photo: 'photo-1559223607-a43c990c692c',
    maxGuests: 80,
    admissionPrice: 15,
  },
  {
    title: 'Rooftop Networking Mixer',
    description:
      'Drinks, introductions and a view of the skyline. Come alone, leave with contacts.',
    eventType: 'Networking',
    location: 'Cindy’s Rooftop, Chicago, IL',
    startsInDays: -68,
    hour: 22,
    durationHours: 3,
    photo: 'photo-1511578314322-379afb476865',
    maxGuests: 60,
    admissionPrice: 0,
  },
  // Ongoing
  {
    title: 'Winter Photography Walks',
    description: 'A multi-day course on low light, composition and editing, out in the city.',
    eventType: 'Workshop',
    location: 'Pike Place Market, Seattle, WA',
    startsInDays: -1,
    hour: 17,
    durationHours: 120,
    photo: 'photo-1452587925148-ce544e77e70d',
    maxGuests: 20,
    admissionPrice: 45,
    mine: true,
  },
  {
    title: 'Maker Week Expo',
    description: 'A week of demos, talks and hands-on stations from local hardware makers.',
    eventType: 'Product Launch',
    location: 'Oregon Convention Center, Portland, OR',
    startsInDays: -2,
    hour: 17,
    durationHours: 144,
    photo: 'photo-1540575467063-178a50c2df87',
    maxGuests: 300,
    admissionPrice: 0,
  },
  // Upcoming
  {
    title: 'Community Coffee & Code',
    description: 'Bring a laptop and whatever you are stuck on. All levels welcome.',
    eventType: 'Networking',
    location: 'Boston Public Library, Boston, MA',
    startsInDays: 4,
    hour: 15,
    durationHours: 3,
    photo: 'photo-1511795409834-ef04bbd61622',
    maxGuests: 35,
    admissionPrice: 0,
    mine: true,
  },
  {
    title: 'Board Game Social',
    description: 'A hundred games, hot chocolate and someone at every table who knows the rules.',
    eventType: 'Social',
    location: 'Mox Boarding House, Bellevue, WA',
    startsInDays: 7,
    hour: 2,
    durationHours: 4,
    photo: 'photo-1511882150382-421056c89033',
    maxGuests: 12,
    admissionPrice: 5,
  },
  {
    title: 'New Year Countdown Party',
    description: 'Live band, late dinner and a toast at midnight.',
    eventType: 'Social',
    location: 'The Fillmore, Philadelphia, PA',
    startsInDays: 15,
    hour: 2,
    durationHours: 5,
    photo: 'photo-1467810563316-b5476525c0f9',
    maxGuests: 150,
    admissionPrice: 40,
    mine: true,
  },
  {
    title: 'Positioning for Small Teams',
    description: 'A hands-on afternoon: leave with a one-page positioning doc for your product.',
    eventType: 'Workshop',
    location: 'WeWork Civic Center, Denver, CO',
    startsInDays: 20,
    hour: 20,
    durationHours: 3,
    photo: 'photo-1552664730-d307ca884978',
    maxGuests: 25,
    admissionPrice: 30,
  },
  {
    title: 'Neighborhood Volunteer Day',
    description: 'Pack and deliver food boxes with a local food bank. Gloves and lunch provided.',
    eventType: 'Team Building',
    location: 'Atlanta Community Food Bank, East Point, GA',
    startsInDays: 25,
    hour: 14,
    durationHours: 5,
    photo: 'photo-1531206715517-5c0ba140b2b8',
    maxGuests: 60,
    admissionPrice: 0,
  },
  {
    title: 'Applied AI Summit',
    description:
      'A day of talks on what teams have put into production, and what they took back out.',
    eventType: 'Conference',
    location: 'Moscone West, San Francisco, CA',
    startsInDays: 34,
    hour: 17,
    durationHours: 9,
    photo: 'photo-1475721027785-f74eccf877e2',
    maxGuests: 250,
    admissionPrice: 120,
    mine: true,
  },
  {
    title: 'Design Portfolio Review',
    description: 'Twenty minutes one-on-one with a senior designer, then an open show and tell.',
    eventType: 'Workshop',
    location: 'Cooper Hewitt, New York, NY',
    startsInDays: 39,
    hour: 19,
    durationHours: 4,
    photo: 'photo-1531058020387-3be344556be6',
    maxGuests: 30,
    admissionPrice: 0,
  },
  {
    title: 'Engineering Leadership Forum',
    description: 'Small-group sessions on hiring, planning and running healthy teams.',
    eventType: 'Conference',
    location: 'Nashville Music City Center, Nashville, TN',
    startsInDays: 48,
    hour: 14,
    durationHours: 8,
    photo: 'photo-1505373877841-8d25f7d46678',
    maxGuests: 90,
    admissionPrice: 75,
  },
  {
    title: 'Mountain Team Retreat',
    description: 'Two nights of hikes, workshops and fires. Cabins and meals are included.',
    eventType: 'Team Building',
    location: 'YMCA of the Rockies, Estes Park, CO',
    startsInDays: 62,
    hour: 16,
    durationHours: 50,
    photo: 'photo-1510798831971-661eb04b3739',
    maxGuests: 40,
    admissionPrice: 180,
  },
  {
    title: 'Spring Charity Gala',
    description: 'Dinner, a silent auction and live music in support of local schools.',
    eventType: 'Social',
    location: 'The Drake Hotel, Chicago, IL',
    startsInDays: 95,
    hour: 23,
    durationHours: 5,
    photo: 'photo-1464366400600-7168b8af9bc3',
    maxGuests: 200,
    admissionPrice: 90,
    mine: true,
  },
]

/** An event that is held in several cities: "Austin Tech Mixer", "Denver Tech Mixer". */
interface Theme {
  name: string
  description: string
  eventType: string
  venues: [string, string]
  hour: number
  durationHours: number
  photos: string[]
  maxGuests: number
  admissionPrice: number
}

const themes: Theme[] = [
  {
    name: 'Founders & Funders Breakfast',
    description: 'Coffee, pastries and short introductions between founders and local investors.',
    eventType: 'Networking',
    venues: ['The Commons', 'Union Hall'],
    hour: 14,
    durationHours: 2,
    photos: ['photo-1495474472287-4d71bcdd2085', 'photo-1543269865-cbf427effbad'],
    maxGuests: 40,
    admissionPrice: 0,
  },
  {
    name: 'Tech Mixer',
    description: 'An easy evening of drinks and introductions for people who build software.',
    eventType: 'Networking',
    venues: ['Lantern Bar', 'The Copper Room'],
    hour: 0,
    durationHours: 3,
    photos: ['photo-1543007630-9710e4a00a20', 'photo-1511578314322-379afb476865'],
    maxGuests: 80,
    admissionPrice: 10,
  },
  {
    name: 'Product People Meetup',
    description: 'Two short talks from product managers, then an hour to compare notes.',
    eventType: 'Networking',
    venues: ['Gallery 12', 'The Brick Loft'],
    hour: 23,
    durationHours: 3,
    photos: ['photo-1515187029135-18ee286d815b', 'photo-1556761175-5973dc0f32e7'],
    maxGuests: 60,
    admissionPrice: 0,
  },
  {
    name: 'Freelancers Social Hour',
    description: 'Meet other independents, swap referrals and trade notes on rates and clients.',
    eventType: 'Networking',
    venues: ['Corner Table Cafe', 'The Reading Room'],
    hour: 22,
    durationHours: 2,
    photos: ['photo-1522202176988-66273c2fd55f', 'photo-1543269865-cbf427effbad'],
    maxGuests: 30,
    admissionPrice: 0,
  },
  {
    name: 'Web Dev Bootcamp',
    description:
      'Build and deploy your first web app in a day. Beginners welcome, laptops required.',
    eventType: 'Workshop',
    venues: ['Maker Loft', 'Code Commons'],
    hour: 15,
    durationHours: 8,
    photos: ['photo-1531482615713-2afd69097998', 'photo-1517694712202-14dd9538aa97'],
    maxGuests: 30,
    admissionPrice: 45,
  },
  {
    name: 'Design Sprint Workshop',
    description:
      'From problem to tested prototype in one afternoon, with a facilitator at every table.',
    eventType: 'Workshop',
    venues: ['Studio Four', 'The Whiteboard Room'],
    hour: 18,
    durationHours: 4,
    photos: ['photo-1558403194-611308249627', 'photo-1552581234-26160f608093'],
    maxGuests: 24,
    admissionPrice: 35,
  },
  {
    name: 'Watercolor Night',
    description: 'A relaxed painting class with all materials provided. No experience needed.',
    eventType: 'Workshop',
    venues: ['Canvas & Co. Studio', 'The Art Annex'],
    hour: 0,
    durationHours: 2,
    photos: ['photo-1513364776144-60967b0f800f'],
    maxGuests: 16,
    admissionPrice: 28,
  },
  {
    name: 'Pasta Making Class',
    description: 'Roll, cut and fill fresh pasta, then sit down together to eat what you made.',
    eventType: 'Workshop',
    venues: ['The Test Kitchen', 'Mesa Cooking School'],
    hour: 23,
    durationHours: 3,
    photos: ['photo-1556910103-1c02745aae4d'],
    maxGuests: 14,
    admissionPrice: 60,
  },
  {
    name: 'Public Speaking Lab',
    description: 'Give a five-minute talk to a friendly room and get practical feedback on it.',
    eventType: 'Workshop',
    venues: ['Forge Meeting Hall', 'The Lecture Room'],
    hour: 23,
    durationHours: 2,
    photos: ['photo-1591115765373-5207764f72e7', 'photo-1524178232363-1fb2b075b655'],
    maxGuests: 25,
    admissionPrice: 15,
  },
  {
    name: 'Data Science Study Group',
    description: 'Work through a real dataset together, from cleaning to a model you can explain.',
    eventType: 'Workshop',
    venues: ['Code Commons', 'Room 204, Central Library'],
    hour: 17,
    durationHours: 3,
    photos: ['photo-1461749280684-dccba630e2f6', 'photo-1542744173-8e7e53415bb0'],
    maxGuests: 20,
    admissionPrice: 0,
  },
  {
    name: 'DevOps Days',
    description: 'Three days of talks and open spaces on shipping and running software.',
    eventType: 'Conference',
    venues: ['Civic Auditorium', 'Harbor Conference Hall'],
    hour: 15,
    durationHours: 57,
    photos: ['photo-1523580494863-6f3031224c94', 'photo-1560439514-4e9645039924'],
    maxGuests: 220,
    admissionPrice: 150,
  },
  {
    name: 'Product Design Conference',
    description: 'A single-track day on research, craft and the business of design.',
    eventType: 'Conference',
    venues: ['Grand Hall', 'The Majestic Theater'],
    hour: 15,
    durationHours: 8,
    photos: ['photo-1531058020387-3be344556be6', 'photo-1540317580384-e5d43616b9aa'],
    maxGuests: 180,
    admissionPrice: 95,
  },
  {
    name: 'Startup Summit',
    description: 'Founders, operators and investors on what it takes to get from zero to one.',
    eventType: 'Conference',
    venues: ['Convention Center, Hall B', 'Exchange Building'],
    hour: 15,
    durationHours: 58,
    photos: ['photo-1475721027785-f74eccf877e2', 'photo-1505373877841-8d25f7d46678'],
    maxGuests: 300,
    admissionPrice: 120,
  },
  {
    name: 'Marketing Leaders Forum',
    description: 'Case studies and candid panels from the teams behind this year’s best campaigns.',
    eventType: 'Conference',
    venues: ['Harbor Conference Hall', 'Grand Hall'],
    hour: 16,
    durationHours: 7,
    photos: ['photo-1560439514-4e9645039924', 'photo-1523580494863-6f3031224c94'],
    maxGuests: 140,
    admissionPrice: 80,
  },
  {
    name: 'Live Music Night',
    description: 'Three local bands, one stage and a dance floor. Doors open an hour early.',
    eventType: 'Social',
    venues: ['The Echo Room', 'Velvet Hall'],
    hour: 1,
    durationHours: 4,
    photos: ['photo-1429962714451-bb934ecdc4ec', 'photo-1501281668745-f7f57925c3b4'],
    maxGuests: 200,
    admissionPrice: 20,
  },
  {
    name: 'Indie Music Festival',
    description:
      'Three days of independent artists across two stages, with food trucks all weekend.',
    eventType: 'Social',
    venues: ['Riverfront Park', 'Fairgrounds, Main Stage'],
    hour: 19,
    durationHours: 56,
    photos: ['photo-1506157786151-b8491531f063', 'photo-1533174072545-7a4b6ad7a6c3'],
    maxGuests: 400,
    admissionPrice: 85,
  },
  {
    name: 'Wine & Cheese Evening',
    description: 'A guided tasting of six wines and the cheeses that go with them.',
    eventType: 'Social',
    venues: ['The Cellar Door', 'Vine Street Tasting Room'],
    hour: 0,
    durationHours: 3,
    photos: ['photo-1510812431401-41d2bd2722f3', 'photo-1414235077428-338989a2e8c0'],
    maxGuests: 28,
    admissionPrice: 40,
  },
  {
    name: 'Book Club Social',
    description: 'This month’s pick, a glass of something and a room of people who finished it.',
    eventType: 'Social',
    venues: ['Paper Lantern Books', 'The Reading Room'],
    hour: 0,
    durationHours: 2,
    photos: ['photo-1532012197267-da84d127e765'],
    maxGuests: 18,
    admissionPrice: 0,
  },
  {
    name: 'Supper Club',
    description: 'A set menu from a guest chef, served family style at shared tables.',
    eventType: 'Social',
    venues: ['The Garden Room', 'Table & Vine'],
    hour: 0,
    durationHours: 3,
    photos: ['photo-1528605248644-14dd04022da1', 'photo-1414235077428-338989a2e8c0'],
    maxGuests: 26,
    admissionPrice: 70,
  },
  {
    name: 'Community Birthday Bash',
    description:
      'We are another year older: cake, music and a toast to everyone who made it happen.',
    eventType: 'Social',
    venues: ['Velvet Hall', 'The Garden Room'],
    hour: 1,
    durationHours: 4,
    photos: ['photo-1530103862676-de8c9debad1d', 'photo-1492684223066-81342ee5ff30'],
    maxGuests: 120,
    admissionPrice: 0,
  },
  {
    name: 'Trivia Night',
    description: 'Teams of up to six, eight rounds and a prize for the best team name.',
    eventType: 'Social',
    venues: ['The Copper Room', 'Lantern Bar'],
    hour: 1,
    durationHours: 3,
    photos: ['photo-1511882150382-421056c89033', 'photo-1543007630-9710e4a00a20'],
    maxGuests: 48,
    admissionPrice: 5,
  },
  {
    name: 'Sunrise Hike',
    description: 'A moderate five-mile loop with a coffee stop at the top. Bring water and layers.',
    eventType: 'Team Building',
    venues: ['Ridge Trailhead', 'North Gate, State Park'],
    hour: 12,
    durationHours: 4,
    photos: ['photo-1551632811-561732d1e306', 'photo-1464207687429-7505649dae38'],
    maxGuests: 20,
    admissionPrice: 0,
  },
  {
    name: 'Community Service Day',
    description: 'Paint, plant and repair alongside neighbors at a local school. Tools provided.',
    eventType: 'Team Building',
    venues: ['Eastside Community Center', 'Lincoln Elementary'],
    hour: 14,
    durationHours: 5,
    photos: ['photo-1469571486292-0ba58a3f068b', 'photo-1531206715517-5c0ba140b2b8'],
    maxGuests: 50,
    admissionPrice: 0,
  },
  {
    name: 'Remote Workers Co-working Day',
    description:
      'Trade the kitchen table for a shared office for a day. Desks, wifi and lunch included.',
    eventType: 'Team Building',
    venues: ['Hive Workspace', 'The Commons'],
    hour: 14,
    durationHours: 8,
    photos: ['photo-1504384308090-c894fdcc538d', 'photo-1552581234-26160f608093'],
    maxGuests: 45,
    admissionPrice: 12,
  },
  {
    name: 'Weekend Getaway',
    description: 'A day outdoors with a group picnic and a walk to the overlook at sunset.',
    eventType: 'Team Building',
    venues: ['Lakeside Picnic Grounds', 'Overlook Point'],
    hour: 18,
    durationHours: 6,
    photos: ['photo-1511632765486-a01980e01a18', 'photo-1529156069898-49953e39b3ac'],
    maxGuests: 32,
    admissionPrice: 15,
  },
  {
    name: 'Hardware Demo Day',
    description: 'Local teams show working prototypes. Try them, break them and meet the builders.',
    eventType: 'Product Launch',
    venues: ['Exchange Building', 'Maker Loft'],
    hour: 21,
    durationHours: 4,
    photos: ['photo-1540575467063-178a50c2df87', 'photo-1556761175-5973dc0f32e7'],
    maxGuests: 150,
    admissionPrice: 0,
  },
  {
    name: 'App Launch Party',
    description: 'A first look at the new app, a live demo and a party to celebrate shipping it.',
    eventType: 'Product Launch',
    venues: ['Velvet Hall', 'The Brick Loft'],
    hour: 1,
    durationHours: 3,
    photos: ['photo-1505236858219-8359eb29e329', 'photo-1514525253161-7a46d19cd819'],
    maxGuests: 100,
    admissionPrice: 0,
  },
  {
    name: 'Open Mic Night',
    description: 'Music, poetry and comedy from anyone brave enough. Sign up at the door.',
    eventType: 'Other',
    venues: ['The Echo Room', 'Corner Table Cafe'],
    hour: 1,
    durationHours: 3,
    photos: ['photo-1493225457124-a3eb161ffa5f', 'photo-1459749411175-04bf5292ceea'],
    maxGuests: 70,
    admissionPrice: 8,
  },
  {
    name: 'Sunset Yoga',
    description: 'An all-levels outdoor class as the sun goes down. Bring a mat and a friend.',
    eventType: 'Other',
    venues: ['Riverfront Park', 'Rooftop Terrace, Hive Workspace'],
    hour: 23,
    durationHours: 1,
    photos: ['photo-1544367567-0f2fcb009e0b'],
    maxGuests: 35,
    admissionPrice: 10,
  },
]

const cities = [
  'Austin, TX',
  'New York, NY',
  'San Francisco, CA',
  'Chicago, IL',
  'Seattle, WA',
  'Portland, OR',
  'Boston, MA',
  'Denver, CO',
  'Atlanta, GA',
  'Nashville, TN',
  'Philadelphia, PA',
  'Miami, FL',
  'Minneapolis, MN',
  'San Diego, CA',
  'Toronto, ON',
  'Vancouver, BC',
]
const CITIES_PER_THEME = 4

// Every theme in four cities, on a day of its own. One in three is in the past.
const generatedEvents: EventTemplate[] = themes.flatMap((theme, themeIndex) =>
  Array.from({ length: CITIES_PER_THEME }, (_, i) => {
    const { name, venues, photos, ...fields } = theme
    const place = cities[(themeIndex + i * (cities.length / CITIES_PER_THEME)) % cities.length]!
    const title = `${place.split(',')[0]!} ${name}`
    const random = randomFor(`days:${title}`)
    const isPast = random() < 0.34
    // The first of a theme that runs for days started yesterday, so it is going on now.
    const startsInDays =
      i === 0 && theme.durationHours > 48
        ? -1
        : isPast
          ? -2 - Math.floor(random() * 170)
          : 2 + Math.floor(random() * 140)
    return {
      ...fields,
      title,
      location: `${venues[i % venues.length]!}, ${place}`,
      startsInDays,
      photo: photos[i % photos.length]!,
      // Half of the themes have one event that the owner hosts.
      mine: i === 1 && themeIndex % 2 === 0,
    }
  }),
)

const eventTemplates: EventTemplate[] = [...handwrittenEvents, ...generatedEvents]

const templateTexts = [
  {
    name: 'Demo: Formal invitation',
    subject: 'You are cordially invited to {{event}}',
    body: `# {{event}}

Dear {{name}},

We would be honored by your presence at **{{event}}** on {{date}}.

Kindly let us know whether you are able to attend. We look forward to welcoming you.`,
  },
  {
    name: 'Demo: Casual get-together',
    subject: '{{name}}, are you coming to {{event}}?',
    body: `# Hey {{name}}!

We're getting people together for **{{event}}** on {{date}}, and we'd love to see you there.

No dress code, no agenda: just good company. Let us know if you're in!`,
  },
  {
    name: 'Demo: Workshop details',
    subject: 'Your invitation to {{event}}: what to expect',
    body: `# Learn with us at {{event}}

Hi {{name}},

We've saved you a place on {{date}}. Here is how to get the most out of it:

- **Bring** a laptop and a charger
- **Arrive** ten minutes early to get set up
- **Ask** anything: every level is welcome

Places are limited, so please answer soon.`,
  },
  {
    name: 'Demo: Conference',
    subject: 'Join us at {{event}}',
    body: `# {{event}}

Hi {{name}},

You're invited to join speakers and peers on **{{date}}** for a day of talks, panels and conversations.

1. Answer this invitation to reserve your seat
2. Add the date to your calendar
3. Tell us at the door who you'd like to meet`,
  },
  {
    name: 'Demo: Fundraiser',
    subject: '{{name}}, help us make {{event}} count',
    body: `# An evening that gives back

Dear {{name}},

On {{date}} we're hosting **{{event}}**, and every seat filled supports a local cause.

> It only works because people like you show up.

Will you join us?`,
  },
  {
    name: 'Demo: Last call',
    subject: 'Last call: {{event}} is almost here',
    body: `# There's still a spot for you

Hi {{name}},

**{{event}}** is coming up on {{date}} and we haven't heard from you yet.

Can you make it? A quick yes or no helps us plan.`,
  },
  {
    name: 'Demo: Save the date',
    subject: 'Save the date: {{event}}',
    body: `# Save the date

Hi {{name}},

Mark your calendar: **{{event}}** is happening on {{date}}.

More details will follow. For now, tell us whether you can make it so we can save you a place.`,
  },
  {
    name: 'Demo: Networking mixer',
    subject: '{{name}}, come meet everyone at {{event}}',
    body: `# Good people, good conversation

Hi {{name}},

Join us for **{{event}}** on {{date}}. It's a relaxed evening to meet people doing interesting work, with no pitches and no name-tag games.

Bring a colleague if you like. Just let us know you're coming.`,
  },
  {
    name: 'Demo: Product launch',
    subject: 'Be the first to see it: {{event}}',
    body: `# We made something new

Hi {{name}},

After months of work it's ready, and we'd like you to be among the first to see it.

**{{event}}**
{{date}}

There will be a live demo, time for questions and something to drink. We hope you'll be there.`,
  },
  {
    name: 'Demo: Dinner party',
    subject: 'Dinner is on us, {{name}}',
    body: `# A seat at the table

Dear {{name}},

We're setting the table for **{{event}}** on {{date}} and we'd love you to join us.

*Let us know about anything you don't eat when you answer.*`,
  },
  {
    name: 'Demo: Volunteer day',
    subject: 'Lend a hand at {{event}}',
    body: `# Many hands, light work

Hi {{name}},

On {{date}} we're getting together for **{{event}}**, and we could use your help.

- No experience needed
- Tools, gloves and lunch are provided
- Come for an hour or stay all day

Can we count on you?`,
  },
  {
    name: 'Demo: Celebration',
    subject: "Let's celebrate, {{name}}!",
    body: `# You're on the list

Hi {{name}},

There's a lot to celebrate, and it wouldn't be a party without you.

**{{event}}** is on {{date}}. Come as you are, stay as long as you like.`,
  },
]

const referralSources: (ReferralSource | 'Unknown')[] = [
  'Social Media',
  'Social Media',
  'Social Media',
  'Email',
  'Email',
  'Referral',
  'Referral',
  'Other',
  'Unknown',
]
const otherReferrals = ['Saw a poster', 'A podcast', 'Local newsletter', 'A coworker’s calendar']

// The first of the made-up people host the events that the owner does not.
const HOST_COUNT = 36
/** The most people who ask to attend one event, however large it is. */
const MAX_RSVPS = 90

export interface DemoData {
  users: (NewUser & { id: string })[]
  events: (NewEvent & { id: string })[]
  registrations: (NewRegistration & { id: string })[]
  invitations: (NewInvitation & { id: string })[]
  emailTemplates: { id: string; userId: string; name: string; subject: string; body: string }[]
}

/** The demo data, dated relative to `now`. `ownerId` hosts some events and has the templates. */
export function buildDemoData(ownerId: string, now: Date): DemoData {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const emailTemplates = templateTexts.map((template) => ({
    ...template,
    id: demoId(`template:${template.name}`),
    userId: ownerId,
  }))
  const data: DemoData = {
    users: people.map((person) => ({ ...person })),
    events: [],
    registrations: [],
    invitations: [],
    emailTemplates,
  }

  eventTemplates.forEach((template, eventIndex) => {
    const { startsInDays, hour, durationHours, photo, mine, ...fields } = template
    const id = demoId(`event:${template.title}`)
    // The same event gets the same guests on every run, whatever the other events are.
    const random = randomFor(`guests:${template.title}`)
    const startsAt = new Date(today + startsInDays * DAY_MS + hour * HOUR_MS)
    const endsAt = new Date(startsAt.getTime() + durationHours * HOUR_MS)
    const hasStarted = startsAt <= now
    const hasEnded = endsAt <= now
    // Everyone answered before the event started, and before now.
    const lastAnswer = Math.min(startsAt.getTime(), now.getTime()) - HOUR_MS

    // A different set of people for each event, in a different order, and never its own host.
    const host = people[Math.floor(random() * HOST_COUNT)]!
    const crowd = people.filter((person) => person !== host)
    for (let i = crowd.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[crowd[i], crowd[j]] = [crowd[j]!, crowd[i]!]
    }

    // Events fill up as they come closer: one that is months away has few requests so far.
    const interest = startsInDays > 30 ? 0.1 + random() * 0.4 : 0.45 + random() * 0.85
    const rsvps = Math.min(Math.round(template.maxGuests * interest), MAX_RSVPS)
    // Spread over the 18 days before the last answer, at most 9 hours apart.
    const gap = Math.min(9 * HOUR_MS, (18 * DAY_MS) / Math.max(rsvps, 1))

    let accepted = 0
    let checkedIn = 0
    crowd.slice(0, rsvps).forEach((person, i) => {
      const createdAt = new Date(lastAnswer - (rsvps - i) * gap)
      const roll = random()
      let status: RegistrationStatus = 'accepted'
      if (roll < 0.08) status = 'declined'
      else if (!hasEnded && roll < 0.3) status = 'open'
      // A full event takes nobody else: the request stays open, or is declined once it is over.
      else if (accepted >= template.maxGuests) status = hasEnded ? 'declined' : 'open'

      const referralSource = referralSources[Math.floor(random() * referralSources.length)]!
      data.registrations.push({
        id: demoId(`registration:${template.title}:${person.email}`),
        eventId: id,
        userId: person.id,
        referralSource,
        referralOther:
          referralSource === 'Other' ? otherReferrals[i % otherReferrals.length]! : null,
        status,
        createdAt,
      })
      if (status !== 'accepted') return

      // Accepting a registration puts its user on the guest list (registrations-repo.ts).
      accepted += 1
      const arrived = hasStarted && random() < 0.86
      if (arrived) checkedIn += 1
      const reviewedAt = new Date(createdAt.getTime() + gap / 2)
      data.invitations.push({
        id: demoId(`invitation:${template.title}:${person.email}`),
        eventId: id,
        email: person.email,
        firstName: person.firstName,
        lastName: person.lastName,
        userId: person.id,
        status: 'accepted',
        respondedAt: reviewedAt,
        // People arrive over the first half hour.
        checkedInAt: arrived
          ? new Date(startsAt.getTime() + Math.floor(random() * 30) * 60_000)
          : null,
        createdAt: reviewedAt,
      })
    })

    // A past event knows what it cost and what it took at the door.
    const cost = 150 + Math.round((template.maxGuests * (3 + random() * 9)) / 10) * 10
    data.events.push({
      ...fields,
      id,
      hostId: mine ? ownerId : host.id,
      startsAt,
      endsAt,
      imageUrl: `https://images.unsplash.com/${photo}?w=600`,
      cost: hasEnded ? cost.toFixed(2) : null,
      actualRevenue: hasEnded ? (template.admissionPrice * checkedIn).toFixed(2) : null,
      isPublic: true,
      rsvpEnabled: true,
      createdAt: new Date(lastAnswer - 21 * DAY_MS),
    })

    // The owner also invited a few people by email, who did not register themselves.
    if (!mine) return
    crowd.slice(rsvps, rsvps + 6).forEach((person, i) => {
      const status = i % 3 === 2 ? 'declined' : 'pending'
      data.invitations.push({
        id: demoId(`invitation:${template.title}:${person.email}`),
        eventId: id,
        email: person.email,
        firstName: person.firstName,
        lastName: person.lastName,
        userId: person.id,
        status,
        respondedAt: status === 'pending' ? null : new Date(lastAnswer),
        templateId: emailTemplates[eventIndex % emailTemplates.length]!.id,
        createdAt: new Date(lastAnswer - 5 * DAY_MS),
      })
    })
  })

  return data
}

/** The ids of everything the script can have made, whoever it was made for. */
export function demoIds(): { users: string[]; events: string[]; emailTemplates: string[] } {
  return {
    users: people.map((person) => person.id),
    events: eventTemplates.map((event) => demoId(`event:${event.title}`)),
    emailTemplates: templateTexts.map((template) => demoId(`template:${template.name}`)),
  }
}
