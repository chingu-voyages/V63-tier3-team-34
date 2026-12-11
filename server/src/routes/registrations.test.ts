import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Event, Invitation, Registration, User } from '../db/schema.js'
import type { AcceptRegistrationState } from '../db/registrations-repo.js'

vi.mock('../db/events-repo.js', () => ({
  findEventById: vi.fn(),
  OPEN_ENDED_EVENT_HOURS: 24,
}))
vi.mock('../db/registrations-repo.js', () => ({
  createRegistration: vi.fn(),
  findRegistrationByEventAndUser: vi.fn(),
  findRegistrationsByEventId: vi.fn(),
  findRegistrationById: vi.fn(),
  declineOpenRegistration: vi.fn(),
  acceptRegistration: vi.fn(),
}))
vi.mock('../db/invitations-repo.js', () => ({
  findInvitationByEventAndUser: vi.fn(),
}))
vi.mock('../db/sessions-repo.js', () => ({
  findUserBySessionId: vi.fn(),
}))

const { findEventById } = await import('../db/events-repo.js')
const {
  createRegistration,
  findRegistrationByEventAndUser,
  findRegistrationById,
  declineOpenRegistration,
  acceptRegistration,
} = await import('../db/registrations-repo.js')
const { findInvitationByEventAndUser } = await import('../db/invitations-repo.js')
const { findUserBySessionId } = await import('../db/sessions-repo.js')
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

const event: Event = {
  id: '14835685-efc2-45f6-b5fc-c78b59d99fc0',
  shareToken: '4u-5zoKZ90hicHJ8buaX7A',
  hostId: host.id,
  title: 'Kickoff',
  description: null,
  location: null,
  startsAt: new Date(Date.now() + 7 * 24 * HOUR_MS),
  endsAt: null,
  eventType: null,
  imageUrl: null,
  maxGuests: null,
  admissionPrice: null,
  isPublic: true,
  rsvpEnabled: true,
  isSample: false,
  createdAt: new Date('2026-11-12T00:00:00Z'),
  updatedAt: new Date('2026-11-12T00:00:00Z'),
}

const registration: Registration = {
  id: '7a1f6a52-4b53-4b0e-9a3c-0d6c1f2b9e10',
  eventId: event.id,
  userId: grace.id,
  referralSource: 'Unknown',
  referralOther: null,
  status: 'open',
  createdAt: new Date('2026-11-20T00:00:00Z'),
  updatedAt: new Date('2026-11-20T00:00:00Z'),
}

const graceInvitation: Invitation = {
  id: 'c0a8012e-0000-4000-8000-000000000002',
  eventId: event.id,
  email: grace.email,
  firstName: 'Grace',
  lastName: 'Hopper',
  phone: null,
  status: 'pending',
  token: 'kq3ZcVbnT0O1p9u4mYx2Hg',
  respondedAt: null,
  userId: grace.id,
  emailSentAt: null,
  checkedInAt: null,
  templateId: null,
  createdAt: new Date('2026-11-20T00:00:00Z'),
  updatedAt: new Date('2026-11-20T00:00:00Z'),
}

const sessionCookie = 'session=test-token'
const registrationsUrl = `/api/events/${event.id}/registrations`
const registrationUrl = `${registrationsUrl}/${registration.id}`

const signedInAs = (user: User) => vi.mocked(findUserBySessionId).mockResolvedValue(user)

const register = (body: object = {}) =>
  request(app).post(registrationsUrl).set('Cookie', sessionCookie).send(body)

const review = (status: string) =>
  request(app).patch(registrationUrl).set('Cookie', sessionCookie).send({ status })

/**
 * Makes `acceptRegistration` behave like the database in the given state: it runs the service's
 * check, and accepts unless the check throws.
 */
function databaseHas(state: Partial<AcceptRegistrationState> = {}) {
  vi.mocked(acceptRegistration).mockImplementation(async (_eventId, _id, check) => {
    check({ event, registration, invitation: undefined, otherAcceptedCount: 0, ...state })
    return { ...registration, status: 'accepted' }
  })
}

beforeEach(() => {
  vi.mocked(findEventById).mockReset().mockResolvedValue(event)
  vi.mocked(findRegistrationByEventAndUser).mockReset().mockResolvedValue(undefined)
  vi.mocked(findInvitationByEventAndUser).mockReset().mockResolvedValue(undefined)
  vi.mocked(createRegistration)
    .mockReset()
    .mockImplementation(async (data) => ({ ...registration, ...data }) as Registration)
  vi.mocked(findRegistrationById).mockReset().mockResolvedValue(registration)
  vi.mocked(declineOpenRegistration)
    .mockReset()
    .mockResolvedValue({ ...registration, status: 'declined' })
  vi.mocked(acceptRegistration).mockReset()
  databaseHas()
  // A guest is signed in unless a test says otherwise.
  vi.mocked(findUserBySessionId).mockReset().mockResolvedValue(grace)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /api/events/:id/registrations', () => {
  it('registers the signed-in user for a public upcoming event', async () => {
    const res = await register({ referralSource: 'Other', referralOther: ' a friend ' })

    expect(res.status).toBe(201)
    expect(res.body.status).toBe('open')
    expect(createRegistration).toHaveBeenCalledExactlyOnceWith({
      eventId: event.id,
      userId: grace.id,
      referralSource: 'Other',
      referralOther: 'a friend',
    })
  })

  it('needs a login', async () => {
    const res = await request(app).post(registrationsUrl).send({})
    expect(res.status).toBe(401)
    expect(createRegistration).not.toHaveBeenCalled()
  })

  it('refuses the host of the event', async () => {
    signedInAs(host)
    const res = await register()

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('You cannot register for your own event')
    expect(createRegistration).not.toHaveBeenCalled()
  })

  it('refuses a private event', async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...event, isPublic: false })
    const res = await register()

    expect(res.status).toBe(403)
    expect(res.body.error).toBe('Only public events take registrations')
    expect(createRegistration).not.toHaveBeenCalled()
  })

  it('refuses an event that has ended', async () => {
    vi.mocked(findEventById).mockResolvedValue({
      ...event,
      startsAt: new Date(Date.now() - 3 * HOUR_MS),
      endsAt: new Date(Date.now() - HOUR_MS),
    })
    const res = await register()

    expect(res.status).toBe(409)
    expect(res.body.error).toBe('This event has already ended')
    expect(createRegistration).not.toHaveBeenCalled()
  })

  it('takes an event without an end time until a day after it starts', async () => {
    vi.mocked(findEventById).mockResolvedValue({
      ...event,
      startsAt: new Date(Date.now() - 23 * HOUR_MS),
    })
    expect((await register()).status).toBe(201)

    vi.mocked(findEventById).mockResolvedValue({
      ...event,
      startsAt: new Date(Date.now() - 25 * HOUR_MS),
    })
    expect((await register()).status).toBe(409)
  })

  it('refuses an event that does not take registrations', async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...event, rsvpEnabled: false })
    expect((await register()).status).toBe(400)
  })

  it('refuses someone who is invited already, whatever their answer', async () => {
    for (const status of ['pending', 'accepted', 'declined'] as const) {
      vi.mocked(findInvitationByEventAndUser).mockResolvedValueOnce({ ...graceInvitation, status })
      const res = await register()
      expect(res.status).toBe(409)
      expect(res.body.error).toBe('You are already invited to this event')
    }
    expect(findInvitationByEventAndUser).toHaveBeenCalledWith(event.id, grace.id)
    expect(createRegistration).not.toHaveBeenCalled()
  })

  it('refuses a second registration', async () => {
    vi.mocked(findRegistrationByEventAndUser).mockResolvedValue(registration)
    const res = await register()

    expect(res.status).toBe(409)
    expect(createRegistration).not.toHaveBeenCalled()
  })

  it('answers 404 for an event that does not exist', async () => {
    vi.mocked(findEventById).mockResolvedValue(undefined)
    expect((await register()).status).toBe(404)
  })
})

describe('GET /api/events/:id/registrations/me', () => {
  const mine = () => request(app).get(`${registrationsUrl}/me`).set('Cookie', sessionCookie)

  it("returns the signed-in user's registration", async () => {
    vi.mocked(findRegistrationByEventAndUser).mockResolvedValue(registration)
    const res = await mine()
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ id: registration.id, status: 'open' })
    expect(findRegistrationByEventAndUser).toHaveBeenCalledWith(event.id, grace.id)
  })

  it('answers null, as JSON, for a user who has not registered', async () => {
    const res = await mine()
    expect(res.status).toBe(200)
    expect(res.text).toBe('null')
  })

  it('answers 404 for an event that does not exist', async () => {
    vi.mocked(findEventById).mockResolvedValue(undefined)
    expect((await mine()).status).toBe(404)
  })
})

describe('PATCH /api/events/:id/registrations/:registrationId', () => {
  beforeEach(() => {
    signedInAs(host)
  })

  it('accepting puts the user on the guest list', async () => {
    const res = await review('accepted')

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('accepted')
    expect(acceptRegistration).toHaveBeenCalledExactlyOnceWith(
      event.id,
      registration.id,
      expect.any(Function),
    )
    expect(declineOpenRegistration).not.toHaveBeenCalled()
  })

  it('refuses to accept when the event is full', async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...event, maxGuests: 2 })
    databaseHas({ event: { ...event, maxGuests: 2 }, otherAcceptedCount: 2 })
    const res = await review('accepted')

    expect(res.status).toBe(409)
    expect(res.body.error).toBe('This event is full')
  })

  it('accepts while there is a spot left', async () => {
    databaseHas({ event: { ...event, maxGuests: 2 }, otherAcceptedCount: 1 })
    expect((await review('accepted')).status).toBe(200)
  })

  it('accepts a user who already has a spot as an invited guest, even when full', async () => {
    databaseHas({
      event: { ...event, maxGuests: 1 },
      invitation: { ...graceInvitation, status: 'accepted' },
      otherAcceptedCount: 1,
    })
    expect((await review('accepted')).status).toBe(200)
  })

  it('needs a spot for a user who was invited but has not accepted', async () => {
    databaseHas({
      event: { ...event, maxGuests: 1 },
      invitation: graceInvitation,
      otherAcceptedCount: 1,
    })
    expect((await review('accepted')).status).toBe(409)
  })

  it('refuses one that was reviewed while it was being accepted', async () => {
    databaseHas({ registration: { ...registration, status: 'declined' } })
    const res = await review('accepted')

    expect(res.status).toBe(409)
    expect(res.body.error).toBe('This registration has already been reviewed')
  })

  it('declines without touching the guest list', async () => {
    const res = await review('declined')

    expect(res.status).toBe(200)
    expect(res.body.status).toBe('declined')
    expect(declineOpenRegistration).toHaveBeenCalledExactlyOnceWith(event.id, registration.id)
    expect(acceptRegistration).not.toHaveBeenCalled()
  })

  it('refuses to decline one that was accepted in the meantime', async () => {
    vi.mocked(declineOpenRegistration).mockResolvedValue(undefined)
    vi.mocked(findRegistrationById)
      .mockResolvedValueOnce(registration)
      .mockResolvedValueOnce({ ...registration, status: 'accepted' })
    expect((await review('declined')).status).toBe(409)
  })

  it('refuses to change a reviewed registration', async () => {
    vi.mocked(findRegistrationById).mockResolvedValue({ ...registration, status: 'accepted' })
    const res = await review('declined')

    expect(res.status).toBe(409)
    expect(declineOpenRegistration).not.toHaveBeenCalled()
    expect(acceptRegistration).not.toHaveBeenCalled()
  })

  it('answers 404 for a registration that does not exist', async () => {
    vi.mocked(findRegistrationById).mockResolvedValue(undefined)
    expect((await review('accepted')).status).toBe(404)
  })

  it('answers 404 when the registration disappears while being accepted', async () => {
    vi.mocked(acceptRegistration).mockResolvedValue(undefined)
    expect((await review('accepted')).status).toBe(404)
  })

  it('is for the host only', async () => {
    signedInAs(grace)
    const res = await review('accepted')

    expect(res.status).toBe(403)
    expect(acceptRegistration).not.toHaveBeenCalled()
  })

  it('does not take "open" as a decision', async () => {
    expect((await review('open')).status).toBe(400)
  })
})
