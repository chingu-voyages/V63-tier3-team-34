import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  createEvent,
  deleteEvent,
  eventImageProblem,
  eventStatus,
  fetchEvent,
  fetchMyEvents,
  toDashboardEvent,
  updateEvent,
  uploadEventImage,
  type ApiEvent,
} from './events'

// Built from local-time parts, so the expected dates and times hold in any timezone.
const local = (...parts: [number, number, number, number?, number?]) =>
  new Date(...parts).toISOString()

const apiEvent: ApiEvent = {
  id: 'ba34b75b-bd29-4ed8-944a-31ec5d690cd8',
  shareToken: 'N-BmF19VFtFEA6IPMJqotw',
  hostId: '0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11',
  title: 'Annual Holiday Gala',
  description: 'Dinner, awards and dancing.',
  location: 'Grand Ballroom',
  startsAt: local(2026, 11, 5, 19, 0),
  endsAt: local(2026, 11, 5, 23, 0),
  eventType: 'Social',
  imageUrl: 'https://images.example.com/gala.png',
  maxGuests: 30,
  admissionPrice: 50,
  actualRevenue: null,
  cost: null,
  isPublic: false,
  rsvpEnabled: true,
  isSample: false,
  createdAt: '2026-11-20T07:08:57.482Z',
  updatedAt: '2026-11-20T07:08:57.482Z',
}

describe('eventStatus', () => {
  it.each([
    ['before the start', new Date(2026, 11, 5, 18, 59), 'Upcoming'],
    ['at the start', new Date(2026, 11, 5, 19, 0), 'Ongoing'],
    ['just before the end', new Date(2026, 11, 5, 22, 59), 'Ongoing'],
    ['at the end', new Date(2026, 11, 5, 23, 0), 'Past'],
  ])('%s', (_name, now, status) => {
    expect(eventStatus(apiEvent, now)).toBe(status)
  })

  it('treats an event without an end time as lasting 24 hours, like the server', () => {
    const open = { ...apiEvent, endsAt: null }
    const start = new Date(open.startsAt).getTime()
    const hour = 60 * 60 * 1000
    expect(eventStatus(open, new Date(start - 1))).toBe('Upcoming')
    expect(eventStatus(open, new Date(start))).toBe('Ongoing')
    expect(eventStatus(open, new Date(start + 24 * hour - 1))).toBe('Ongoing')
    expect(eventStatus(open, new Date(start + 24 * hour))).toBe('Past')
  })
})

describe('fetchMyEvents', () => {
  const list = {
    events: [apiEvent],
    pagination: { page: 2, pageSize: 12, total: 13, totalPages: 2 },
    counts: { all: 13, upcoming: 13, ongoing: 0, past: 0 },
  }
  afterEach(() => vi.unstubAllGlobals())

  it('asks for a page and returns the list as the server sent it', async () => {
    const fetchMock = vi.fn(async () => Response.json(list))
    vi.stubGlobal('fetch', fetchMock)
    expect(await fetchMyEvents({ page: 2, pageSize: 12 })).toEqual(list)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      '/api/events?page=2&pageSize=12&isSample=false',
    )
  })

  it('asks for only the events the user created, or only the samples', async () => {
    const fetchMock = vi.fn(async () => Response.json(list))
    vi.stubGlobal('fetch', fetchMock)
    await fetchMyEvents({ page: 1, pageSize: 12, isSample: false })
    await fetchMyEvents({ page: 1, pageSize: 12, isSample: true })
    expect(fetchMock.mock.calls).toEqual([
      ['/api/events?page=1&pageSize=12&isSample=false'],
      ['/api/events?page=1&pageSize=12&isSample=true'],
    ])
  })

  it('adds the status and an encoded search when they are given', async () => {
    const fetchMock = vi.fn(async () => Response.json(list))
    vi.stubGlobal('fetch', fetchMock)
    await fetchMyEvents({ page: 1, pageSize: 12, status: 'past', search: 'R&D 50% off' })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      '/api/events?page=1&pageSize=12&isSample=false&status=past&search=R%26D+50%25+off',
    )
  })

  it('rejects when the server answers with an error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 401 })),
    )

    await expect(fetchMyEvents({ page: 1, pageSize: 12 })).rejects.toThrow(
      'You are signed out. Sign in again, then retry.',
    )
  })
})

describe('toDashboardEvent', () => {
  it('formats the start and carries the other fields over', () => {
    expect(toDashboardEvent(apiEvent, new Date(2026, 11, 1))).toEqual({
      id: apiEvent.id,
      hostId: apiEvent.hostId,
      title: 'Annual Holiday Gala',
      description: 'Dinner, awards and dancing.',
      eventType: 'Social',
      admissionPrice: 50,
      actualRevenue: null,
      cost: null,
      maxGuests: 30,
      date: 'Dec 05, 2026',
      time: '7:00 PM',
      location: 'Grand Ballroom',
      status: 'Upcoming',
      image: 'https://images.example.com/gala.png',
      startsAt: apiEvent.startsAt,
      endsAt: apiEvent.endsAt,
      imageUrl: 'https://images.example.com/gala.png',
      isPublic: false,
      rsvpEnabled: true,
    })
  })

  it('fills in for the fields the API leaves empty', () => {
    const bare: ApiEvent = {
      ...apiEvent,
      description: null,
      location: null,
      endsAt: null,
      eventType: null,
      imageUrl: null,
      maxGuests: null,
      admissionPrice: null,
      actualRevenue: null,
      cost: null,
    }
    expect(toDashboardEvent(bare, new Date(2026, 11, 1))).toMatchObject({
      description: undefined,
      eventType: undefined,
      admissionPrice: null,
      actualRevenue: null,
      cost: null,
      maxGuests: null,
      location: '',
      image: '/event_pic.avif',
      // The stand-in picture is only for display: the event itself still has none.
      imageUrl: null,
      endsAt: null,
    })
  })
})

describe('fetchEvent', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('returns the event with that id', async () => {
    const fetchMock = vi.fn(async () => Response.json(apiEvent))
    vi.stubGlobal('fetch', fetchMock)
    expect(await fetchEvent(apiEvent.id)).toEqual(apiEvent)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`/api/events/${apiEvent.id}`)
  })

  it('returns null when no event has that id', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ error: 'Event not found' }, { status: 404 })),
    )
    expect(await fetchEvent(apiEvent.id)).toBeNull()
  })

  it('rejects when the server answers with another error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 500 })),
    )
    await expect(fetchEvent(apiEvent.id)).rejects.toThrow('responded 500')
  })
})

describe('createEvent, updateEvent and deleteEvent', () => {
  afterEach(() => vi.unstubAllGlobals())

  const input = { title: 'Kickoff', startsAt: '2026-12-01T18:00:00.000Z', maxGuests: null }
  const stub = (response: () => Response) => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => response())
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('posts a new event as JSON and returns what the server created', async () => {
    const fetchMock = stub(() => Response.json(apiEvent, { status: 201 }))
    expect(await createEvent(input)).toEqual(apiEvent)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/events')
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } })
    expect(JSON.parse(init!.body as string)).toEqual(input)
  })

  it('patches the given fields of an event', async () => {
    const fetchMock = stub(() => Response.json(apiEvent))
    expect(await updateEvent(apiEvent.id, { title: 'Retro' })).toEqual(apiEvent)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(`/api/events/${apiEvent.id}`)
    expect(init!.method).toBe('PATCH')
    expect(JSON.parse(init!.body as string)).toEqual({ title: 'Retro' })
  })

  it('deletes an event, and takes one that is already gone as deleted', async () => {
    const fetchMock = stub(() => new Response(null, { status: 204 }))
    await deleteEvent(apiEvent.id)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`/api/events/${apiEvent.id}`, {
      method: 'DELETE',
    })

    stub(() => Response.json({ error: 'Event not found' }, { status: 404 }))
    await expect(deleteEvent(apiEvent.id)).resolves.toBeUndefined()
  })

  it.each([
    [
      'every validation problem',
      () =>
        Response.json(
          { error: 'Validation failed', details: ['title cannot be empty', 'bad image'] },
          { status: 400 },
        ),
      400,
      ['title cannot be empty', 'bad image'],
    ],
    [
      'the reason when there are no details',
      () => Response.json({ error: 'Only the host of this event can do that' }, { status: 403 }),
      403,
      ['Only the host of this event can do that'],
    ],
    [
      'a request to sign in again when the session has ended',
      () => Response.json({ error: 'Authentication required' }, { status: 401 }),
      401,
      ['You are signed out. Sign in again, then retry.'],
    ],
    [
      'the status when the answer is not JSON',
      () => new Response('<html>Bad gateway</html>', { status: 502 }),
      502,
      ['The server answered with an error (502).'],
    ],
  ])('rejects with %s', async (_name, response, status, messages) => {
    for (const request of [
      () => createEvent(input),
      () => updateEvent(apiEvent.id, input),
      () => deleteEvent(apiEvent.id),
    ]) {
      stub(response)
      const error = await request().catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(ApiError)
      expect(error).toMatchObject({ status, messages })
    }
  })
})

describe('eventImageProblem', () => {
  const MB = 1024 * 1024

  it.each(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])('accepts %s', (type) => {
    expect(eventImageProblem({ type, size: 5 * MB })).toBeNull()
  })

  it.each(['image/gif', 'image/svg+xml', 'image/heic', 'application/pdf', ''])(
    'refuses the type "%s"',
    (type) => {
      expect(eventImageProblem({ type, size: 1000 })).toBe(
        'Choose a JPEG, PNG, WebP or AVIF image.',
      )
    },
  )

  it('refuses a file over 5 MB', () => {
    expect(eventImageProblem({ type: 'image/png', size: 5 * MB + 1 })).toBe(
      'Choose an image of 5 MB or smaller.',
    )
  })
})

describe('uploadEventImage', () => {
  afterEach(() => vi.unstubAllGlobals())

  const file = new File(['image bytes'], 'gala.png', { type: 'image/png' })
  const stub = (response: () => Response) => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => response())
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('posts the file itself, with its type, and returns the URL of the stored image', async () => {
    const url = 'https://storage.googleapis.com/bucket/events/user/image.png'
    const fetchMock = stub(() => Response.json({ url }, { status: 201 }))
    expect(await uploadEventImage(file)).toBe(url)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: file,
    })
  })

  it.each([
    [
      'the reason the server gives',
      () => Response.json({ error: 'The image must be 5 MB or smaller' }, { status: 413 }),
      413,
      ['The image must be 5 MB or smaller'],
    ],
    [
      'a request to sign in again when the session has ended',
      () => Response.json({ error: 'Authentication required' }, { status: 401 }),
      401,
      ['You are signed out. Sign in again, then retry.'],
    ],
    [
      'the status when a proxy in between refuses the file',
      () => new Response('<html>Request Entity Too Large</html>', { status: 413 }),
      413,
      ['The server answered with an error (413).'],
    ],
  ])('rejects with %s', async (_name, response, status, messages) => {
    stub(response)
    const error = await uploadEventImage(file).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status, messages })
  })
})
