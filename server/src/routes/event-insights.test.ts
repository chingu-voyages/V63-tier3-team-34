import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Event, Invitation, User } from '../db/schema.js'

vi.mock('../db/events-repo.js', () => ({
  findEventById: vi.fn(),
  OPEN_ENDED_EVENT_HOURS: 24,
}))
vi.mock('../db/registrations-repo.js', () => ({
  findRegistrationsByEventId: vi.fn(),
}))
vi.mock('../db/invitations-repo.js', () => ({
  findInvitationsByEventId: vi.fn(),
}))
// Whether the server has an AI provider. Tests switch it off to get a server without a key.
const ai = vi.hoisted(() => ({ configured: true }))
vi.mock('../ai/index.js', () => ({
  writer: { write: vi.fn() },
  get aiConfigured() {
    return ai.configured
  },
}))
vi.mock('../db/sessions-repo.js', () => ({
  findUserBySessionId: vi.fn(),
}))

const { findEventById } = await import('../db/events-repo.js')
const { findRegistrationsByEventId } = await import('../db/registrations-repo.js')
const { findInvitationsByEventId } = await import('../db/invitations-repo.js')
const { writer } = await import('../ai/index.js')
const { findUserBySessionId } = await import('../db/sessions-repo.js')
const { forgetAiInsights, MAX_AI_INSIGHTS_PER_HOUR } =
  await import('../services/event-insights-service.js')
const { MAX_LISTED } = await import('../services/event-insights-data-service.js')
const { app } = await import('../app.js')

const host: User = {
  id: '0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  avatarUrl: null,
  defaultTemplateGiven: false,
  createdAt: new Date('2026-11-01T00:00:00Z'),
  updatedAt: new Date('2026-11-01T00:00:00Z'),
}
const grace: User = {
  ...host,
  id: '22222222-2222-4222-8222-222222222222',
  email: 'grace@example.com',
  firstName: 'Grace',
  lastName: 'Hopper',
}

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

const event: Event = {
  id: '14835685-efc2-45f6-b5fc-c78b59d99fc0',
  shareToken: '4u-5zoKZ90hicHJ8buaX7A',
  hostId: host.id,
  title: 'Kickoff',
  description: 'Drinks, a short talk and a tour of the new office.',
  location: 'Pier 9, Rotterdam',
  startsAt: new Date(Date.now() + 7 * DAY_MS),
  endsAt: new Date(Date.now() + 7 * DAY_MS + 3 * HOUR_MS),
  eventType: 'Networking',
  imageUrl: null,
  maxGuests: 10,
  admissionPrice: 25,
  cost: '120.00',
  actualRevenue: null,
  isPublic: true,
  rsvpEnabled: true,
  isSample: false,
  createdAt: new Date(Date.now() - 14 * DAY_MS),
  updatedAt: new Date(Date.now() - 14 * DAY_MS),
}

const invitation = (fields: Partial<Invitation>): Invitation => ({
  id: 'c0a8012e-0000-4000-8000-000000000001',
  eventId: event.id,
  email: 'linus@example.com',
  firstName: 'Linus',
  lastName: 'Torvalds',
  phone: '+31 6 1234 5678',
  status: 'pending',
  token: 'kq3ZcVbnT0O1p9u4mYx2Hg',
  respondedAt: null,
  userId: null,
  emailSentAt: new Date('2026-12-10T09:00:00Z'),
  checkedInAt: null,
  templateId: null,
  createdAt: new Date('2026-12-10T09:00:00Z'),
  updatedAt: new Date('2026-12-10T09:00:00Z'),
  ...fields,
})

// Linus has not answered, Margaret declined, and Grace registered and was accepted.
const invitations: Invitation[] = [
  invitation({}),
  invitation({
    id: 'c0a8012e-0000-4000-8000-000000000002',
    email: 'margaret@example.com',
    firstName: 'Margaret',
    lastName: 'Hamilton',
    phone: null,
    status: 'declined',
    respondedAt: new Date('2026-12-11T18:30:45Z'),
  }),
  invitation({
    id: 'c0a8012e-0000-4000-8000-000000000003',
    email: grace.email,
    firstName: grace.firstName,
    lastName: grace.lastName,
    phone: null,
    status: 'accepted',
    respondedAt: new Date('2026-12-12T08:00:00Z'),
    userId: grace.id,
    emailSentAt: null,
    createdAt: new Date('2026-12-12T08:00:00Z'),
  }),
]

type RegistrationRow = Awaited<ReturnType<typeof findRegistrationsByEventId>>[number]

const registrations: RegistrationRow[] = [
  {
    id: '7a1f6a52-4b53-4b0e-9a3c-0d6c1f2b9e10',
    eventId: event.id,
    userId: grace.id,
    firstName: grace.firstName,
    lastName: grace.lastName,
    email: grace.email,
    referralSource: 'Social Media',
    referralOther: null,
    status: 'accepted',
    createdAt: new Date('2026-12-11T20:15:00Z'),
  },
  {
    id: '7a1f6a52-4b53-4b0e-9a3c-0d6c1f2b9e11',
    eventId: event.id,
    userId: '33333333-3333-4333-8333-333333333333',
    firstName: 'Barbara',
    lastName: 'Liskov',
    email: 'barbara@example.com',
    referralSource: 'Other',
    referralOther: 'A poster at the library',
    status: 'open',
    createdAt: new Date('2026-12-13T07:45:00Z'),
  },
]

const answer = {
  summary: 'One of ten spots is taken a week before the event.',
  insights: [
    {
      title: 'Most spots are still free',
      observation: '1 of 10 spots is taken and 1 guest has not answered.',
      recommendation: 'Accept the open registration and remind the guest who has not answered.',
      priority: 'high',
    },
  ],
}

const sessionCookie = 'session=test-token'
const insightsUrl = `/api/events/${event.id}/insights`
const askForInsights = () => request(app).post(insightsUrl).set('Cookie', sessionCookie)

/** What the model was given: its instructions, and the data of the event. */
function sentToTheModel() {
  const [messages, options] = vi.mocked(writer.write).mock.calls[0]!
  const [system, user] = messages
  return {
    system: system!.content,
    text: user!.content,
    data: JSON.parse(user!.content.slice(user!.content.indexOf('{'))),
    options,
  }
}

beforeEach(() => {
  ai.configured = true
  forgetAiInsights()
  vi.mocked(findUserBySessionId).mockReset().mockResolvedValue(host)
  vi.mocked(findEventById).mockReset().mockResolvedValue(event)
  vi.mocked(findInvitationsByEventId).mockReset().mockResolvedValue(invitations)
  vi.mocked(findRegistrationsByEventId).mockReset().mockResolvedValue(registrations)
  vi.mocked(writer.write).mockReset().mockResolvedValue(JSON.stringify(answer))
})

describe('POST /api/events/:id/insights', () => {
  it('returns what the AI makes of the event', async () => {
    const res = await askForInsights()
    expect(res.status).toBe(200)
    expect(res.body).toEqual(answer)
    expect(sentToTheModel().options).toEqual({ json: true, maxTokens: 2000 })
  })

  it('tells the AI everything about the event as the host set it up', async () => {
    await askForInsights()
    const { data } = sentToTheModel()
    expect(data.event).toMatchObject({
      title: 'Kickoff',
      description: 'Drinks, a short talk and a tour of the new office.',
      eventType: 'Networking',
      location: 'Pier 9, Rotterdam',
      phase: 'upcoming',
      daysUntilStart: 7,
      daysSinceCreated: 14,
      isPublic: true,
      registrationEnabled: true,
      takesRegistrationsNow: true,
      hasImage: false,
      capacity: 10,
      admissionPrice: 25,
    })
    expect(data.event.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/)
  })

  it('tells the AI about every guest and every registration, and the figures of both', async () => {
    await askForInsights()
    const { data } = sentToTheModel()
    expect(data.guests).toEqual({
      total: 3,
      accepted: 1,
      pending: 1,
      declined: 1,
      invitationEmailsSent: 2,
      addedByAcceptedRegistration: 1,
      checkedIn: 0,
      spotsLeft: 9,
      answeredPercentage: 66.7,
      acceptedPercentage: 33.3,
      capacityUsedPercentage: 10,
      checkInPercentage: 0,
      notListed: 0,
      list: [
        {
          status: 'pending',
          addedAt: '2026-12-10T09:00Z',
          emailSentAt: '2026-12-10T09:00Z',
          answeredAt: null,
          checkedInAt: null,
          viaRegistration: false,
        },
        {
          status: 'declined',
          addedAt: '2026-12-10T09:00Z',
          emailSentAt: '2026-12-10T09:00Z',
          answeredAt: '2026-12-11T18:30Z',
          checkedInAt: null,
          viaRegistration: false,
        },
        {
          status: 'accepted',
          addedAt: '2026-12-12T08:00Z',
          emailSentAt: null,
          answeredAt: '2026-12-12T08:00Z',
          checkedInAt: null,
          viaRegistration: true,
        },
      ],
    })
    expect(data.registrations).toEqual({
      total: 2,
      open: 1,
      accepted: 1,
      declined: 0,
      bySource: {
        'Social Media': { registrations: 1, accepted: 1, checkedIn: 0 },
        Other: { registrations: 1, accepted: 0, checkedIn: 0 },
      },
      notListed: 0,
      list: [
        {
          status: 'accepted',
          registeredAt: '2026-12-11T20:15Z',
          source: 'Social Media',
          sourceInTheirWords: null,
          checkedIn: false,
        },
        {
          status: 'open',
          registeredAt: '2026-12-13T07:45Z',
          source: 'Other',
          sourceInTheirWords: 'A poster at the library',
          checkedIn: false,
        },
      ],
    })
    expect(data.financials).toEqual({
      admissionPrice: 25,
      maximumRevenue: 250,
      expectedRevenue: 25,
      actualRevenue: null,
      cost: 120,
      expectedProfit: -95,
      actualProfit: null,
    })
  })

  it('counts who came, per source, once the event is over', async () => {
    vi.mocked(findEventById).mockResolvedValue({
      ...event,
      startsAt: new Date(Date.now() - 2 * DAY_MS),
      endsAt: new Date(Date.now() - 2 * DAY_MS + 3 * HOUR_MS),
      actualRevenue: '20.00',
    })
    vi.mocked(findInvitationsByEventId).mockResolvedValue(
      invitations.map((guest) =>
        guest.userId === grace.id ? { ...guest, checkedInAt: new Date() } : guest,
      ),
    )
    await askForInsights()
    const { data } = sentToTheModel()
    expect(data.event).toMatchObject({
      phase: 'ended',
      daysUntilStart: null,
      takesRegistrationsNow: false,
    })
    expect(data.guests).toMatchObject({ checkedIn: 1, checkInPercentage: 100 })
    expect(data.registrations.bySource['Social Media']).toEqual({
      registrations: 1,
      accepted: 1,
      checkedIn: 1,
    })
    expect(data.registrations.list[0].checkedIn).toBe(true)
    expect(data.financials).toMatchObject({ actualRevenue: 20, actualProfit: -100 })
  })

  it('does not make up figures the host never entered', async () => {
    vi.mocked(findEventById).mockResolvedValue({
      ...event,
      maxGuests: null,
      admissionPrice: null,
      cost: null,
    })
    vi.mocked(findInvitationsByEventId).mockResolvedValue([])
    vi.mocked(findRegistrationsByEventId).mockResolvedValue([])
    await askForInsights()
    const { data } = sentToTheModel()
    expect(data.guests).toMatchObject({
      total: 0,
      spotsLeft: null,
      answeredPercentage: null,
      capacityUsedPercentage: null,
      checkInPercentage: null,
      list: [],
    })
    expect(data.financials).toEqual({
      admissionPrice: null,
      maximumRevenue: null,
      expectedRevenue: 0,
      actualRevenue: null,
      cost: null,
      expectedProfit: null,
      actualProfit: null,
    })
  })

  it('tells the AI nobody’s name, email address or phone number', async () => {
    await askForInsights()
    const { system, text } = sentToTheModel()
    const personal = [
      host.email,
      host.firstName,
      host.lastName,
      ...invitations.flatMap((guest) => [
        guest.email,
        guest.firstName,
        guest.lastName,
        guest.phone,
      ]),
      ...registrations.flatMap((row) => [row.email, row.firstName, row.lastName]),
      // Ids and the links that work without a login are nobody's business either.
      host.id,
      grace.id,
      event.id,
      event.shareToken,
      ...invitations.map((guest) => guest.token),
    ].filter((value): value is string => Boolean(value))
    for (const value of personal) {
      expect(system + text, value).not.toContain(value)
    }
  })

  it('lists only the newest guests of a long guest list, and still counts them all', async () => {
    const many = Array.from({ length: MAX_LISTED + 5 }, (_, index) =>
      invitation({
        email: `guest${index}@example.com`,
        createdAt: new Date(Date.UTC(2026, 11, 1, 0, index)),
      }),
    )
    vi.mocked(findInvitationsByEventId).mockResolvedValue(many)
    await askForInsights()
    const { guests } = sentToTheModel().data
    expect(guests.total).toBe(MAX_LISTED + 5)
    expect(guests.notListed).toBe(5)
    expect(guests.list).toHaveLength(MAX_LISTED)
    expect(guests.list[0].addedAt).toBe('2026-12-01T00:05Z')
  })

  it('needs a login', async () => {
    vi.mocked(findUserBySessionId).mockResolvedValue(undefined)
    expect((await askForInsights()).status).toBe(401)
    expect(writer.write).not.toHaveBeenCalled()
  })

  it('is for the host only', async () => {
    vi.mocked(findUserBySessionId).mockResolvedValue(grace)
    const res = await askForInsights()
    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Only the host of this event can do that' })
    expect(writer.write).not.toHaveBeenCalled()
  })

  it('says so when the event does not exist', async () => {
    vi.mocked(findEventById).mockResolvedValue(undefined)
    expect((await askForInsights()).status).toBe(404)
    expect(writer.write).not.toHaveBeenCalled()
  })

  it('says so when the server has no AI provider', async () => {
    ai.configured = false
    const res = await askForInsights()
    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: 'This server is not set up for AI insights' })
    expect(writer.write).not.toHaveBeenCalled()
  })

  it('says so when the AI fails, without the provider’s own words', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(writer.write).mockRejectedValue(new Error('DeepSeek refused the request (402)'))
    const res = await askForInsights()
    expect(res.status).toBe(502)
    expect(res.body).toEqual({ error: 'The AI could not analyze this event. Try again later' })
  })

  it('says so when the AI answers with something else than insights', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(writer.write).mockResolvedValue('{"summary": "The event is')
    const res = await askForInsights()
    expect(res.status).toBe(502)
    expect(res.body).toEqual({ error: 'The AI gave an answer that could not be read. Try again' })
  })

  it('stops a host who asks too often', async () => {
    for (let i = 0; i < MAX_AI_INSIGHTS_PER_HOUR; i++) {
      expect((await askForInsights()).status).toBe(200)
    }
    const res = await askForInsights()
    expect(res.status).toBe(429)
    expect(res.body.error).toBe(
      'You have reached the limit of 20 AI insights in an hour. Try again later',
    )
    expect(writer.write).toHaveBeenCalledTimes(MAX_AI_INSIGHTS_PER_HOUR)
  })
})
