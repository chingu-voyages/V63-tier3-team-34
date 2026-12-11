import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Event, User } from '../db/schema.js'

vi.mock('../db/events-repo.js', () => ({
  createEvent: vi.fn(),
  findEventById: vi.fn(),
  findEventsPageByHostId: vi.fn(),
  countEventsByStatus: vi.fn(),
  findAllEventsPage: vi.fn(),
  countAllEventsByStatus: vi.fn(),
  findAttendingEventsPage: vi.fn(),
  countAttendingEventsByStatus: vi.fn(),
  findEventByShareToken: vi.fn(),
  updateEvent: vi.fn(),
  deleteEvent: vi.fn(),
  OPEN_ENDED_EVENT_HOURS: 24,
}))

vi.mock('../db/sessions-repo.js', () => ({
  findUserBySessionId: vi.fn(),
}))

// Uploaded images: a storage that only records what it is asked to remove.
vi.mock('../storage/index.js', () => ({
  imagesOnDisk: false,
  DISK_IMAGES_PATH: '/api/uploads',
  imageStorage: {
    save: vi.fn(),
    remove: vi.fn(),
    keyFromUrl: (url: string) =>
      url.startsWith('https://storage.example.com/')
        ? url.slice('https://storage.example.com/'.length)
        : null,
  },
}))

const {
  createEvent,
  findEventById,
  findEventsPageByHostId,
  countEventsByStatus,
  findAllEventsPage,
  countAllEventsByStatus,
  findAttendingEventsPage,
  countAttendingEventsByStatus,
  findEventByShareToken,
  updateEvent,
  deleteEvent,
} = await import('../db/events-repo.js')
const { findUserBySessionId } = await import('../db/sessions-repo.js')
const { imageStorage } = await import('../storage/index.js')
const { app } = await import('../app.js')

const invalidDate = (name: string) =>
  `${name} must be an ISO 8601 date-time with a timezone, e.g. 2026-12-01T18:00:00Z`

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

const sample: Event = {
  id: '14835685-efc2-45f6-b5fc-c78b59d99fc0',
  shareToken: '4u-5zoKZ90hicHJ8buaX7A',
  hostId: host.id,
  title: 'Kickoff',
  description: null,
  location: null,
  startsAt: new Date('2026-12-01T18:00:00Z'),
  endsAt: null,
  eventType: null,
  imageUrl: null,
  maxGuests: null,
  admissionPrice: null,
  isPublic: false,
  rsvpEnabled: true,
  isSample: false,
  createdAt: new Date('2026-11-12T00:00:00Z'),
  updatedAt: new Date('2026-11-12T00:00:00Z'),
}

// A day before the events of these tests: an event cannot be created in the past, so the clock
// is held where their dates are still to come. Only `Date` is faked; timers run as usual.
const NOW = new Date('2026-11-30T12:00:00Z')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  vi.mocked(createEvent).mockReset()
  vi.mocked(findEventById).mockReset()
  vi.mocked(findEventsPageByHostId).mockReset().mockResolvedValue({ events: [], total: 0 })
  vi.mocked(countEventsByStatus)
    .mockReset()
    .mockResolvedValue({ all: 0, upcoming: 0, ongoing: 0, past: 0 })
  vi.mocked(findAllEventsPage).mockReset().mockResolvedValue({ events: [], total: 0 })
  vi.mocked(countAllEventsByStatus)
    .mockReset()
    .mockResolvedValue({ all: 0, upcoming: 0, ongoing: 0, past: 0 })
  vi.mocked(findAttendingEventsPage).mockReset().mockResolvedValue({ events: [], total: 0 })
  vi.mocked(countAttendingEventsByStatus)
    .mockReset()
    .mockResolvedValue({ all: 0, upcoming: 0, ongoing: 0, past: 0 })
  vi.mocked(findEventByShareToken).mockReset()
  vi.mocked(updateEvent).mockReset()
  vi.mocked(deleteEvent).mockReset()
  vi.mocked(imageStorage.remove).mockReset().mockResolvedValue()
  // Any request that carries a session cookie is treated as the host being logged in.
  vi.mocked(findUserBySessionId).mockReset().mockResolvedValue(host)
})

afterEach(() => {
  vi.useRealTimers()
})

const sessionCookie = 'session=test-token'

/** A create request from a logged-in user. */
const postEvent = () => request(app).post('/api/events').set('Cookie', sessionCookie)

describe('POST /api/events', () => {
  it('rejects a request without a session cookie', async () => {
    const res = await request(app)
      .post('/api/events')
      .send({ title: 'Kickoff', startsAt: '2026-12-01T18:00:00Z' })
    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Authentication required' })
    expect(createEvent).not.toHaveBeenCalled()
  })

  it('rejects an unknown or expired session', async () => {
    vi.mocked(findUserBySessionId).mockResolvedValue(undefined)
    const res = await postEvent().send({ title: 'Kickoff', startsAt: '2026-12-01T18:00:00Z' })
    expect(res.status).toBe(401)
    expect(createEvent).not.toHaveBeenCalled()
  })

  it('ignores a client-supplied hostId', async () => {
    vi.mocked(createEvent).mockResolvedValue(sample)
    await postEvent().send({
      title: 'Kickoff',
      startsAt: '2026-12-01T18:00:00Z',
      hostId: '11111111-1111-4111-8111-111111111111',
    })
    expect(vi.mocked(createEvent).mock.calls[0]![0]).toHaveProperty('hostId', host.id)
  })

  it('creates an event and returns it with a shareToken', async () => {
    vi.mocked(createEvent).mockResolvedValue(sample)
    const res = await postEvent().send({ title: 'Kickoff', startsAt: '2026-12-01T18:00:00Z' })
    expect(res.status).toBe(201)
    expect(res.body.shareToken).toBe(sample.shareToken)
    expect(createEvent).toHaveBeenCalledWith({
      hostId: host.id,
      title: 'Kickoff',
      startsAt: new Date('2026-12-01T18:00:00Z'),
    })
  })

  it('trims text and stores blank optional fields as null', async () => {
    vi.mocked(createEvent).mockResolvedValue(sample)
    const res = await postEvent().send({
      title: ' Kickoff ',
      startsAt: '2026-12-01T20:00:00+02:00',
      endsAt: '',
      description: '  ',
      location: ' HQ ',
    })
    expect(res.status).toBe(201)
    expect(createEvent).toHaveBeenCalledWith({
      hostId: host.id,
      title: 'Kickoff',
      startsAt: new Date('2026-12-01T18:00:00Z'),
      endsAt: null,
      description: null,
      location: 'HQ',
    })
  })

  it('accepts the event type, image, capacity and settings fields', async () => {
    vi.mocked(createEvent).mockResolvedValue(sample)
    const res = await postEvent().send({
      title: 'Kickoff',
      startsAt: '2026-12-01T18:00:00Z',
      eventType: ' Team Building ',
      imageUrl: 'https://images.example.com/kickoff.png',
      maxGuests: 50,
      admissionPrice: 19.99,
      isPublic: true,
      rsvpEnabled: false,
    })
    expect(res.status).toBe(201)
    expect(createEvent).toHaveBeenCalledWith({
      hostId: host.id,
      title: 'Kickoff',
      startsAt: new Date('2026-12-01T18:00:00Z'),
      eventType: 'Team Building',
      imageUrl: 'https://images.example.com/kickoff.png',
      maxGuests: 50,
      admissionPrice: 19.99,
      isPublic: true,
      rsvpEnabled: false,
    })
  })

  it('treats blank optional number and image fields as null', async () => {
    vi.mocked(createEvent).mockResolvedValue(sample)
    const res = await postEvent().send({
      title: 'Kickoff',
      startsAt: '2026-12-01T18:00:00Z',
      eventType: '',
      imageUrl: '',
      maxGuests: '',
      admissionPrice: '',
    })
    expect(res.status).toBe(201)
    expect(createEvent).toHaveBeenCalledWith({
      hostId: host.id,
      title: 'Kickoff',
      startsAt: new Date('2026-12-01T18:00:00Z'),
      eventType: null,
      imageUrl: null,
      maxGuests: null,
      admissionPrice: null,
    })
  })

  it('rejects invalid event type, image, capacity and settings fields', async () => {
    const res = await postEvent().send({
      title: 'Kickoff',
      startsAt: '2026-12-01T18:00:00Z',
      eventType: 'x'.repeat(51),
      imageUrl: 'blob:http://localhost:5173/3f1c',
      maxGuests: 0,
      admissionPrice: 9.999,
      isPublic: 'yes',
      rsvpEnabled: null,
    })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([
      'eventType must be at most 50 characters',
      'imageUrl must be an http or https URL',
      'maxGuests must be a whole number of at least 1',
      'admissionPrice must be a number of at least 0 with at most 2 decimal places',
      'isPublic must be true or false',
      'rsvpEnabled must be true or false',
    ])
    expect(createEvent).not.toHaveBeenCalled()
  })

  it.each([
    [
      'maxGuests as a string',
      { maxGuests: '50' },
      'maxGuests must be a whole number of at least 1',
    ],
    [
      'maxGuests with decimals',
      { maxGuests: 2.5 },
      'maxGuests must be a whole number of at least 1',
    ],
    [
      'maxGuests beyond the column range',
      { maxGuests: 3_000_000_000 },
      'maxGuests must be a whole number of at least 1',
    ],
    [
      'a negative admissionPrice',
      { admissionPrice: -1 },
      'admissionPrice must be a number of at least 0 with at most 2 decimal places',
    ],
    [
      'an admissionPrice beyond the column range',
      { admissionPrice: 100_000_000 },
      'admissionPrice must be a number of at least 0 with at most 2 decimal places',
    ],
    [
      'a javascript: imageUrl',
      { imageUrl: 'javascript:alert(1)' },
      'imageUrl must be an http or https URL',
    ],
    [
      'a data: imageUrl',
      { imageUrl: 'data:image/png;base64,AAAA' },
      'imageUrl must be an http or https URL',
    ],
  ])('rejects %s', async (_name, fields, expected) => {
    const res = await postEvent().send({
      title: 'Kickoff',
      startsAt: '2026-12-01T18:00:00Z',
      ...fields,
    })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([expected])
  })

  it('accepts a localhost imageUrl and a free admissionPrice of 0', async () => {
    vi.mocked(createEvent).mockResolvedValue(sample)
    const res = await postEvent().send({
      title: 'Kickoff',
      startsAt: '2026-12-01T18:00:00Z',
      imageUrl: 'http://localhost:3000/kickoff.png',
      admissionPrice: 0,
    })
    expect(res.status).toBe(201)
  })

  it('ignores guestEmails, which were replaced by invitations', async () => {
    vi.mocked(createEvent).mockResolvedValue(sample)
    const res = await postEvent().send({
      title: 'Kickoff',
      startsAt: '2026-12-01T18:00:00Z',
      guestEmails: ['ada@example.com'],
    })
    expect(res.status).toBe(201)
    expect(vi.mocked(createEvent).mock.calls[0]![0]).not.toHaveProperty('guestEmails')
    expect(res.body).not.toHaveProperty('guestEmails')
  })

  it('ignores a client-supplied shareToken', async () => {
    vi.mocked(createEvent).mockResolvedValue(sample)
    await postEvent().send({
      title: 'Kickoff',
      startsAt: '2026-12-01T18:00:00Z',
      shareToken: 'mine',
    })
    expect(vi.mocked(createEvent).mock.calls[0]![0]).not.toHaveProperty('shareToken')
  })

  it('rejects a missing title and invalid dates', async () => {
    const res = await postEvent().send({
      startsAt: 'yesterday-ish',
      endsAt: '2026-12-01T18:00:00Z',
    })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Validation failed')
    expect(res.body.details).toEqual(['title is required', invalidDate('startsAt')])
    expect(createEvent).not.toHaveBeenCalled()
  })

  it('rejects a date-time without a timezone', async () => {
    const res = await postEvent().send({ title: 'Kickoff', startsAt: '2026-12-01T18:00:00' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([invalidDate('startsAt')])
  })

  it('rejects a request without a JSON body', async () => {
    const res = await postEvent()
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['Request body must be a JSON object'])
  })

  it('rejects an event that starts in the past', async () => {
    const res = await postEvent().send({ title: 'Kickoff', startsAt: '2026-11-30T11:59:00Z' })
    expect(res.status).toBe(400)
    expect(res.body).toEqual({
      error: 'Validation failed',
      details: ['startsAt must be in the future'],
    })
    expect(createEvent).not.toHaveBeenCalled()
  })

  it('rejects endsAt before startsAt', async () => {
    const res = await postEvent().send({
      title: 'Kickoff',
      startsAt: '2026-12-01T18:00:00Z',
      endsAt: '2026-12-01T17:00:00Z',
    })
    expect(res.status).toBe(400)
    expect(res.body.details).toContain('endsAt must be after startsAt')
  })
})

describe('GET /api/events/all', () => {
  it('needs a login', async () => {
    const res = await request(app).get('/api/events/all')
    expect(res.status).toBe(401)
    expect(findAllEventsPage).not.toHaveBeenCalled()
  })

  it('lists and counts only what the logged-in user can see', async () => {
    vi.mocked(findAllEventsPage).mockResolvedValue({ events: [sample], total: 1 })
    vi.mocked(countAllEventsByStatus).mockResolvedValue({
      all: 1,
      upcoming: 1,
      ongoing: 0,
      past: 0,
    })

    const res = await request(app)
      .get('/api/events/all?status=upcoming')
      .set('Cookie', sessionCookie)
    expect(res.status).toBe(200)
    expect(res.body.events.map((event: { id: string }) => event.id)).toEqual([sample.id])
    expect(res.body.counts).toEqual({ all: 1, upcoming: 1, ongoing: 0, past: 0 })

    // The viewer decides which private events are in: only their own.
    const [viewerId, filter, page, now] = vi.mocked(findAllEventsPage).mock.calls[0]!
    expect(viewerId).toBe(host.id)
    expect(filter).toEqual({ status: 'upcoming', isSample: undefined, search: undefined })
    expect(page).toEqual({ limit: 20, offset: 0 })
    expect(countAllEventsByStatus).toHaveBeenCalledExactlyOnceWith(host.id, now)
  })
})

describe('GET /api/events/attending', () => {
  it('needs a login', async () => {
    const res = await request(app).get('/api/events/attending')
    expect(res.status).toBe(401)
    expect(findAttendingEventsPage).not.toHaveBeenCalled()
  })

  it("lists the events the logged-in user is going to, not an event with the id 'attending'", async () => {
    const other: Event = { ...sample, hostId: '11111111-1111-4111-8111-111111111111' }
    vi.mocked(findAttendingEventsPage).mockResolvedValue({ events: [other], total: 13 })
    vi.mocked(countAttendingEventsByStatus).mockResolvedValue({
      all: 13,
      upcoming: 10,
      ongoing: 0,
      past: 3,
    })

    const res = await request(app)
      .get('/api/events/attending?page=2&pageSize=12&search=kick')
      .set('Cookie', sessionCookie)
    expect(res.status).toBe(200)
    expect(res.body.events.map((event: { id: string }) => event.id)).toEqual([other.id])
    expect(res.body.pagination).toEqual({ page: 2, pageSize: 12, total: 13, totalPages: 2 })
    expect(res.body.counts).toEqual({ all: 13, upcoming: 10, ongoing: 0, past: 3 })
    expect(findEventById).not.toHaveBeenCalled()

    const [userId, filter, page, now] = vi.mocked(findAttendingEventsPage).mock.calls[0]!
    expect(userId).toBe(host.id)
    expect(filter).toEqual({ status: undefined, isSample: undefined, search: 'kick' })
    expect(page).toEqual({ limit: 12, offset: 12 })
    expect(countAttendingEventsByStatus).toHaveBeenCalledExactlyOnceWith(host.id, now)
  })
})

describe('GET /api/events', () => {
  const listEvents = (query = '') =>
    request(app).get(`/api/events${query}`).set('Cookie', sessionCookie)

  it('rejects a request without a session cookie', async () => {
    const res = await request(app).get('/api/events')
    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Authentication required' })
    expect(findEventsPageByHostId).not.toHaveBeenCalled()
    expect(countEventsByStatus).not.toHaveBeenCalled()
  })

  it('returns the first page of the events the logged-in user hosts', async () => {
    const later: Event = {
      ...sample,
      id: '2f0c6a55-0a4e-4f0b-9a3e-6d1b8a7c5e21',
      title: 'Retro',
      startsAt: new Date('2026-12-15T18:00:00Z'),
    }
    vi.mocked(findEventsPageByHostId).mockResolvedValue({ events: [sample, later], total: 45 })
    vi.mocked(countEventsByStatus).mockResolvedValue({
      all: 60,
      upcoming: 40,
      ongoing: 5,
      past: 15,
    })

    const res = await listEvents()
    expect(res.status).toBe(200)
    expect(res.body.events.map((event: { id: string }) => event.id)).toEqual([sample.id, later.id])
    expect(res.body.events[0]).toMatchObject({
      title: 'Kickoff',
      hostId: host.id,
      shareToken: sample.shareToken,
      startsAt: '2026-12-01T18:00:00.000Z',
    })
    expect(res.body.pagination).toEqual({ page: 1, pageSize: 20, total: 45, totalPages: 3 })
    expect(res.body.counts).toEqual({ all: 60, upcoming: 40, ongoing: 5, past: 15 })

    // No filter, the default page size, and one moment in time for the list and the counts.
    const [hostId, filter, page, now] = vi.mocked(findEventsPageByHostId).mock.calls[0]!
    expect(hostId).toBe(host.id)
    expect(filter).toEqual({ status: undefined, isSample: undefined, search: undefined })
    expect(page).toEqual({ limit: 20, offset: 0 })
    expect(countEventsByStatus).toHaveBeenCalledExactlyOnceWith(host.id, now)
  })

  it('passes the page, page size, status and search on', async () => {
    vi.mocked(findEventsPageByHostId).mockResolvedValue({ events: [sample], total: 31 })
    const res = await listEvents('?page=3&pageSize=12&status=upcoming&search=%20Kick%20off%20')
    expect(res.status).toBe(200)
    expect(res.body.pagination).toEqual({ page: 3, pageSize: 12, total: 31, totalPages: 3 })
    const [, filter, page] = vi.mocked(findEventsPageByHostId).mock.calls[0]!
    expect(filter).toEqual({ status: 'upcoming', isSample: undefined, search: 'Kick off' })
    expect(page).toEqual({ limit: 12, offset: 24 })
  })

  it.each([
    ['?isSample=false', false],
    ['?isSample=true', true],
  ])('lists only created or only sample events for %s', async (query, isSample) => {
    await listEvents(query)
    expect(vi.mocked(findEventsPageByHostId).mock.calls[0]![1]).toMatchObject({ isSample })
  })

  it('treats parameters that are given without a value as left out', async () => {
    const res = await listEvents('?page=&pageSize=&status=&isSample=&search=')
    expect(res.status).toBe(200)
    const [, filter, page] = vi.mocked(findEventsPageByHostId).mock.calls[0]!
    expect(filter).toEqual({ status: undefined, isSample: undefined, search: undefined })
    expect(page).toEqual({ limit: 20, offset: 0 })
  })

  it('returns an empty first page for a user with no events', async () => {
    const res = await listEvents()
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      events: [],
      pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      counts: { all: 0, upcoming: 0, ongoing: 0, past: 0 },
    })
  })

  it('returns no events, not an error, for a page past the last one', async () => {
    vi.mocked(findEventsPageByHostId).mockResolvedValue({ events: [], total: 45 })
    const res = await listEvents('?page=9')
    expect(res.status).toBe(200)
    expect(res.body.events).toEqual([])
    expect(res.body.pagination).toEqual({ page: 9, pageSize: 20, total: 45, totalPages: 3 })
  })

  it("only ever lists the caller's own events, whatever the query string says", async () => {
    await listEvents('?hostId=11111111-1111-4111-8111-111111111111')
    expect(vi.mocked(findEventsPageByHostId).mock.calls[0]![0]).toBe(host.id)
    expect(vi.mocked(countEventsByStatus).mock.calls[0]![0]).toBe(host.id)
  })

  it.each([
    ['?page=0', 'page must be a whole number of at least 1'],
    ['?page=-1', 'page must be a whole number of at least 1'],
    ['?page=1.5', 'page must be a whole number of at least 1'],
    ['?page=abc', 'page must be a whole number of at least 1'],
    ['?page=1&page=2', 'page must be a whole number of at least 1'],
    ['?page=1000001', 'page must be at most 1000000'],
    ['?pageSize=0', 'pageSize must be a whole number from 1 to 100'],
    ['?pageSize=101', 'pageSize must be a whole number from 1 to 100'],
    ['?pageSize=ten', 'pageSize must be a whole number from 1 to 100'],
    ['?status=cancelled', 'status must be one of upcoming, ongoing, past'],
    ['?status=Upcoming', 'status must be one of upcoming, ongoing, past'],
    ['?isSample=yes', 'isSample must be true or false'],
    ['?isSample=1', 'isSample must be true or false'],
    [`?search=${'x'.repeat(101)}`, 'search must be at most 100 characters'],
    ['?search=a&search=b', 'search must be a string'],
  ])('rejects %s', async (query, message) => {
    const res = await listEvents(query)
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'Validation failed', details: [message] })
    expect(findEventsPageByHostId).not.toHaveBeenCalled()
  })

  it('reports every invalid parameter at once', async () => {
    const res = await listEvents('?page=0&pageSize=500&status=soon')
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([
      'page must be a whole number of at least 1',
      'pageSize must be a whole number from 1 to 100',
      'status must be one of upcoming, ongoing, past',
    ])
  })
})

describe('GET /api/events/share/:shareToken', () => {
  it('returns the event for a known token', async () => {
    vi.mocked(findEventByShareToken).mockResolvedValue(sample)
    const res = await request(app).get(`/api/events/share/${sample.shareToken}`)
    expect(res.status).toBe(200)
    expect(res.body.title).toBe('Kickoff')
    expect(findEventByShareToken).toHaveBeenCalledWith(sample.shareToken)
  })

  it('returns 404 for an unknown token', async () => {
    vi.mocked(findEventByShareToken).mockResolvedValue(undefined)
    const res = await request(app).get('/api/events/share/nope')
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Event not found')
  })
})

describe('GET /api/events/:id', () => {
  it('returns the event for a known id', async () => {
    vi.mocked(findEventById).mockResolvedValue(sample)
    const res = await request(app).get(`/api/events/${sample.id}`)
    expect(res.status).toBe(200)
    expect(res.body.id).toBe(sample.id)
    expect(findEventById).toHaveBeenCalledWith(sample.id)
  })

  it('returns 404 for an unknown id', async () => {
    vi.mocked(findEventById).mockResolvedValue(undefined)
    const res = await request(app).get(`/api/events/${sample.id}`)
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Event not found')
  })

  it('rejects an id that is not a UUID without querying', async () => {
    const res = await request(app).get('/api/events/not-a-uuid')
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['id must be a valid UUID'])
    expect(findEventById).not.toHaveBeenCalled()
  })
})

describe('PATCH /api/events/:id', () => {
  it('rejects a request without a session', async () => {
    const res = await request(app).patch(`/api/events/${sample.id}`).send({ title: 'Kickoff v2' })
    expect(res.status).toBe(401)
    expect(findEventById).not.toHaveBeenCalled()
    expect(updateEvent).not.toHaveBeenCalled()
  })

  it.each([
    ['an event hosted by someone else', '11111111-1111-4111-8111-111111111111'],
    ['an event from before logins, which has no host', null],
  ])('refuses to change %s', async (_name, hostId) => {
    vi.mocked(findEventById).mockResolvedValue({ ...sample, hostId })
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ title: 'Kickoff v2' })
    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Only the host of this event can do that' })
    expect(updateEvent).not.toHaveBeenCalled()
  })

  it('updates only the fields that were sent', async () => {
    vi.mocked(findEventById).mockResolvedValue(sample)
    vi.mocked(updateEvent).mockResolvedValue({ ...sample, title: 'Kickoff v2' })
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ title: ' Kickoff v2 ' })
    expect(res.status).toBe(200)
    expect(res.body.title).toBe('Kickoff v2')
    expect(updateEvent).toHaveBeenCalledWith(sample.id, { title: 'Kickoff v2' })
  })

  it('clears nullable fields sent as null', async () => {
    const existing = { ...sample, location: 'HQ', endsAt: new Date('2026-12-01T20:00:00Z') }
    vi.mocked(findEventById).mockResolvedValue(existing)
    vi.mocked(updateEvent).mockResolvedValue(sample)
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ location: null, endsAt: null })
    expect(res.status).toBe(200)
    expect(updateEvent).toHaveBeenCalledWith(sample.id, { location: null, endsAt: null })
  })

  it('updates the event type, capacity and settings fields', async () => {
    vi.mocked(findEventById).mockResolvedValue(sample)
    vi.mocked(updateEvent).mockResolvedValue(sample)
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({
        eventType: 'Workshop',
        maxGuests: 20,
        isPublic: true,
        rsvpEnabled: false,
      })
    expect(res.status).toBe(200)
    expect(updateEvent).toHaveBeenCalledWith(sample.id, {
      eventType: 'Workshop',
      maxGuests: 20,
      isPublic: true,
      rsvpEnabled: false,
    })
  })

  it('clears the nullable new fields with null', async () => {
    vi.mocked(findEventById).mockResolvedValue(sample)
    vi.mocked(updateEvent).mockResolvedValue(sample)
    const cleared = {
      eventType: null,
      imageUrl: null,
      maxGuests: null,
      admissionPrice: null,
    }
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send(cleared)
    expect(res.status).toBe(200)
    expect(updateEvent).toHaveBeenCalledWith(sample.id, cleared)
  })

  it('rejects null for the boolean settings', async () => {
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ isPublic: null, rsvpEnabled: null })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([
      'isPublic must be true or false',
      'rsvpEnabled must be true or false',
    ])
    expect(updateEvent).not.toHaveBeenCalled()
  })

  it('ignores id and shareToken in the body', async () => {
    vi.mocked(findEventById).mockResolvedValue(sample)
    vi.mocked(updateEvent).mockResolvedValue(sample)
    await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ title: 'Kickoff', id: 'other', shareToken: 'mine' })
    expect(updateEvent).toHaveBeenCalledWith(sample.id, { title: 'Kickoff' })
  })

  it('rejects an empty title, a cleared startsAt and invalid dates', async () => {
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ title: '  ', startsAt: null, endsAt: 'later' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([
      'title cannot be empty',
      invalidDate('startsAt'),
      invalidDate('endsAt'),
    ])
    expect(updateEvent).not.toHaveBeenCalled()
  })

  it('rejects a body with no updatable fields', async () => {
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ shareToken: 'mine' })
    expect(res.status).toBe(400)
    expect(findEventById).not.toHaveBeenCalled()
    expect(updateEvent).not.toHaveBeenCalled()
  })

  it('rejects a new endsAt that is before the stored startsAt', async () => {
    vi.mocked(findEventById).mockResolvedValue(sample)
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ endsAt: '2026-12-01T17:00:00Z' })
    expect(res.status).toBe(400)
    expect(res.body.details).toContain('endsAt must be after startsAt')
    expect(updateEvent).not.toHaveBeenCalled()
  })

  it('rejects a new startsAt that is after the stored endsAt', async () => {
    vi.mocked(findEventById).mockResolvedValue({
      ...sample,
      endsAt: new Date('2026-12-01T20:00:00Z'),
    })
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ startsAt: '2026-12-01T21:00:00Z' })
    expect(res.status).toBe(400)
    expect(res.body.details).toContain('endsAt must be after startsAt')
    expect(updateEvent).not.toHaveBeenCalled()
  })

  it('rejects a startsAt that is moved into the past', async () => {
    vi.mocked(findEventById).mockResolvedValue(sample)
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ startsAt: '2026-11-29T18:00:00Z' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['startsAt must be in the future'])
    expect(updateEvent).not.toHaveBeenCalled()
  })

  it('still changes an event that has started, when its start stays where it is', async () => {
    const started = { ...sample, startsAt: new Date('2026-11-29T18:00:00Z') }
    vi.mocked(findEventById).mockResolvedValue(started)
    vi.mocked(updateEvent).mockResolvedValue({ ...started, title: 'Kickoff, day two' })
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      // The edit form sends every field, the start it already has among them.
      .send({ title: 'Kickoff, day two', startsAt: '2026-11-29T18:00:00.000Z' })
    expect(res.status).toBe(200)
    expect(updateEvent).toHaveBeenCalledOnce()
  })

  it('returns 404 for an unknown id', async () => {
    vi.mocked(findEventById).mockResolvedValue(undefined)
    const res = await request(app)
      .patch(`/api/events/${sample.id}`)
      .set('Cookie', sessionCookie)
      .send({ title: 'Kickoff' })
    expect(res.status).toBe(404)
    expect(updateEvent).not.toHaveBeenCalled()
  })

  it('rejects an id that is not a UUID', async () => {
    const res = await request(app)
      .patch('/api/events/not-a-uuid')
      .set('Cookie', sessionCookie)
      .send({ title: 'Kickoff' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['id must be a valid UUID'])
    expect(findEventById).not.toHaveBeenCalled()
  })
})

describe('DELETE /api/events/:id', () => {
  it('rejects a request without a session', async () => {
    const res = await request(app).delete(`/api/events/${sample.id}`)
    expect(res.status).toBe(401)
    expect(deleteEvent).not.toHaveBeenCalled()
  })

  it.each([
    ['an event hosted by someone else', '11111111-1111-4111-8111-111111111111'],
    ['an event from before logins, which has no host', null],
  ])('refuses to delete %s', async (_name, hostId) => {
    vi.mocked(findEventById).mockResolvedValue({ ...sample, hostId })
    const res = await request(app).delete(`/api/events/${sample.id}`).set('Cookie', sessionCookie)
    expect(res.status).toBe(403)
    expect(deleteEvent).not.toHaveBeenCalled()
  })

  it('deletes the event and returns 204', async () => {
    vi.mocked(findEventById).mockResolvedValue(sample)
    vi.mocked(deleteEvent).mockResolvedValue(true)
    const res = await request(app).delete(`/api/events/${sample.id}`).set('Cookie', sessionCookie)
    expect(res.status).toBe(204)
    expect(res.body).toEqual({})
    expect(deleteEvent).toHaveBeenCalledWith(sample.id)
  })

  it('returns 404 for an unknown id', async () => {
    vi.mocked(findEventById).mockResolvedValue(undefined)
    const res = await request(app).delete(`/api/events/${sample.id}`).set('Cookie', sessionCookie)
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Event not found')
  })

  it('rejects an id that is not a UUID without querying', async () => {
    const res = await request(app).delete('/api/events/not-a-uuid').set('Cookie', sessionCookie)
    expect(res.status).toBe(400)
    expect(deleteEvent).not.toHaveBeenCalled()
  })
})

describe('the uploaded image of an event', () => {
  const key = (userId: string, file: string) => `events/${userId}/${file}`
  const urlOf = (imageKey: string) => `https://storage.example.com/${imageKey}`

  const oldKey = key(host.id, '5b0f4f0c-2d6e-4b7a-9a52-0d6c1f2b9e10.png')
  const newKey = key(host.id, '9c1e7a34-8f0b-4c2d-b6a1-3e5f7a9b1c2d.jpg')
  const withImage: Event = { ...sample, imageUrl: urlOf(oldKey) }

  const patch = (body: object) =>
    request(app).patch(`/api/events/${sample.id}`).set('Cookie', sessionCookie).send(body)
  const remove = () => request(app).delete(`/api/events/${sample.id}`).set('Cookie', sessionCookie)

  it('is removed when the event gets another image', async () => {
    vi.mocked(findEventById).mockResolvedValue(withImage)
    vi.mocked(updateEvent).mockResolvedValue({ ...withImage, imageUrl: urlOf(newKey) })
    const res = await patch({ imageUrl: urlOf(newKey) })
    expect(res.status).toBe(200)
    expect(imageStorage.remove).toHaveBeenCalledExactlyOnceWith(oldKey)
  })

  it('is removed when the image is taken off the event', async () => {
    vi.mocked(findEventById).mockResolvedValue(withImage)
    vi.mocked(updateEvent).mockResolvedValue({ ...withImage, imageUrl: null })
    await patch({ imageUrl: null })
    expect(imageStorage.remove).toHaveBeenCalledExactlyOnceWith(oldKey)
  })

  it('is removed when the event is deleted', async () => {
    vi.mocked(findEventById).mockResolvedValue(withImage)
    vi.mocked(deleteEvent).mockResolvedValue(true)
    const res = await remove()
    expect(res.status).toBe(204)
    expect(imageStorage.remove).toHaveBeenCalledExactlyOnceWith(oldKey)
  })

  it('is kept when an update leaves the image as it is', async () => {
    vi.mocked(findEventById).mockResolvedValue(withImage)
    vi.mocked(updateEvent).mockResolvedValue({ ...withImage, title: 'Kickoff v2' })
    await patch({ title: 'Kickoff v2' })
    await patch({ title: 'Kickoff v2', imageUrl: withImage.imageUrl })
    expect(imageStorage.remove).not.toHaveBeenCalled()
  })

  it('is kept when the update or the delete is refused', async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...withImage, hostId: null })
    expect((await patch({ imageUrl: null })).status).toBe(403)
    expect((await remove()).status).toBe(403)
    expect(imageStorage.remove).not.toHaveBeenCalled()
  })

  it.each([
    ['an image hosted elsewhere', 'https://images.unsplash.com/photo-1517457373958?w=600'],
    [
      'an image another user uploaded',
      urlOf(
        key('11111111-1111-4111-8111-111111111111', '5b0f4f0c-2d6e-4b7a-9a52-0d6c1f2b9e10.png'),
      ),
    ],
    ['a stored file that is not an event image', urlOf('avatars/ada.png')],
    ['a key that climbs out of the user folder', urlOf(`events/${host.id}/../../secrets.png`)],
  ])('leaves %s alone', async (_name, imageUrl) => {
    vi.mocked(findEventById).mockResolvedValue({ ...sample, imageUrl })
    vi.mocked(updateEvent).mockResolvedValue({ ...sample, imageUrl: null })
    vi.mocked(deleteEvent).mockResolvedValue(true)
    await patch({ imageUrl: null })
    await remove()
    expect(imageStorage.remove).not.toHaveBeenCalled()
  })

  it('still changes and deletes the event when the file cannot be removed', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(imageStorage.remove).mockRejectedValue(new Error('bucket is gone'))
    vi.mocked(findEventById).mockResolvedValue(withImage)
    vi.mocked(updateEvent).mockResolvedValue({ ...withImage, imageUrl: null })
    vi.mocked(deleteEvent).mockResolvedValue(true)
    expect((await patch({ imageUrl: null })).status).toBe(200)
    expect((await remove()).status).toBe(204)
    expect(logged).toHaveBeenCalledTimes(2)
    logged.mockRestore()
  })
})
