import { act, render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { eventStatus, type ApiEvent, type EventList } from './lib/events'
import type { Invitation } from './lib/invitations'
import { saveEventDraft } from './components/dashboard/eventDraft'
import { fakeIndexedDB } from './test-indexeddb'

const ada = {
  id: '0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  avatarUrl: 'https://avatars.example.com/ada.png',
  createdAt: '2026-11-25T07:08:57.482Z',
}

// Built from local-time parts, so the dates and times on screen are the same in any timezone.
const local = (...parts: [number, number, number, number, number]) =>
  new Date(...parts).toISOString()

const gala: ApiEvent = {
  id: 'ba34b75b-bd29-4ed8-944a-31ec5d690cd8',
  shareToken: 'N-BmF19VFtFEA6IPMJqotw',
  hostId: ada.id,
  title: 'Annual Holiday Gala',
  description: 'Dinner, awards and dancing.',
  location: 'Grand Ballroom',
  startsAt: local(2999, 11, 5, 19, 0),
  endsAt: local(2999, 11, 5, 23, 0),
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
const springGala: ApiEvent = {
  ...gala,
  id: '2f0c6a55-0a4e-4f0b-9a3e-6d1b8a7c5e21',
  title: 'Spring Gala',
  startsAt: local(2020, 4, 10, 19, 0),
  endsAt: local(2020, 4, 10, 23, 0),
  maxGuests: null,
  admissionPrice: 0,
}

/** `count` upcoming events, "Meetup 01" first, each starting a day after the one before. */
const meetups = (count: number): ApiEvent[] =>
  Array.from({ length: count }, (_, index) => ({
    ...gala,
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    title: `Meetup ${String(index + 1).padStart(2, '0')}`,
    startsAt: local(2999, 0, index + 1, 18, 0),
    endsAt: local(2999, 0, index + 1, 20, 0),
  }))

/** What GET /api/events answers for `events`: the status filter, search and paging of the server. */
function listEvents(events: ApiEvent[], query: URLSearchParams): EventList {
  const now = new Date()
  const statusOf = (event: ApiEvent) => eventStatus(event, now).toLowerCase()
  const status = query.get('status')
  const isSample = query.get('isSample')
  const search = (query.get('search') ?? '').toLowerCase()
  const matching = events
    .filter((event) => !status || statusOf(event) === status)
    .filter((event) => isSample === null || String(event.isSample) === isSample)
    .filter((event) => event.title.toLowerCase().includes(search))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const page = Number(query.get('page') ?? 1)
  const pageSize = Number(query.get('pageSize') ?? 20)
  const count = (wanted: string) => events.filter((event) => statusOf(event) === wanted).length
  return {
    events: matching.slice((page - 1) * pageSize, page * pageSize),
    pagination: {
      page,
      pageSize,
      total: matching.length,
      totalPages: Math.ceil(matching.length / pageSize),
    },
    counts: {
      all: events.length,
      upcoming: count('upcoming'),
      ongoing: count('ongoing'),
      past: count('past'),
    },
  }
}

/**
 * Stands in for the server: answers /api/auth/me with `user`, lists `events` on /api/events,
 * returns one of them on /api/events/:id, and accepts a logout. Creating, changing and deleting
 * an event changes the `events` array that was passed in. An uploaded image is stored nowhere:
 * every upload is answered with `uploadedImageUrl`.
 */
const uploadedImageUrl = 'https://storage.example.com/events/ada/launch.png'

function stubServer(
  user: typeof ada | null,
  events: ApiEvent[] = [],
  // `emailsFail`: guests are invited but their emails do not go out. `invitingFails`: the
  // server refuses to invite anyone.
  // `attending`: the events of other hosts the user has accepted an invitation to.
  { emailsFail = false, invitingFails = false, attending = [] as ApiEvent[] } = {},
) {
  // The guests of all events, as the server would keep them.
  const invitations: Invitation[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/me') return Response.json({ user })
    if (url.startsWith('/api/events/attending?')) {
      if (!user) return new Response(null, { status: 401 })
      return Response.json(listEvents(attending, new URLSearchParams(url.split('?')[1])))
    }
    if (url.startsWith('/api/events/all?') || url.startsWith('/api/events?')) {
      if (!user) return new Response(null, { status: 401 })
      return Response.json(listEvents(events, new URLSearchParams(url.split('?')[1])))
    }
    if (url === '/api/events' && init?.method === 'POST') {
      const created: ApiEvent = {
        ...gala,
        description: null,
        location: null,
        endsAt: null,
        eventType: null,
        imageUrl: null,
        maxGuests: null,
        admissionPrice: null,
        actualRevenue: null,
        cost: null,
        ...(JSON.parse(init.body as string) as Partial<ApiEvent>),
        id: `11111111-1111-4111-8111-${String(events.length + 1).padStart(12, '0')}`,
      }
      events.push(created)
      return Response.json(created, { status: 201 })
    }
    // Fetch all registrations for an event (organizer)
    if (/^\/api\/events\/[^/]+\/registrations$/.test(url)) {
      if (!user) return new Response(null, { status: 401 })
      return Response.json([])
    }

    // Fetch the current user's registration
    if (/^\/api\/events\/[^/]+\/registrations\/me$/.test(url)) {
      if (!user) return new Response(null, { status: 401 })
      return Response.json(null)
    }
    // The user's own invitation to an event: none of the user's are in these tests.
    if (/^\/api\/events\/[^/]+\/invitations\/me$/.test(url)) {
      if (!user) return new Response(null, { status: 401 })
      return Response.json({ invitation: null })
    }
    // The guests of an event (host only): inviting them and listing them.
    if (/^\/api\/events\/[^/]+\/invitations$/.test(url)) {
      if (!user) return new Response(null, { status: 401 })
      const eventId = url.split('/')[3]!
      if (init?.method === 'POST') {
        if (invitingFails) return Response.json({ error: 'Internal server error' }, { status: 500 })
        const { guests } = JSON.parse(init.body as string) as { guests: Partial<Invitation>[] }
        const created = guests.map((guest, i): Invitation => ({
          id: `22222222-2222-4222-8222-${String(invitations.length + i + 1).padStart(12, '0')}`,
          eventId,
          email: guest.email!,
          firstName: guest.firstName ?? null,
          lastName: guest.lastName ?? null,
          phone: guest.phone ?? null,
          status: 'pending',
          token: `token-${invitations.length + i + 1}`,
          respondedAt: null,
          userId: null,
          emailSentAt: emailsFail ? null : '2999-01-01T00:00:00.000Z',
          checkedInAt: null,
          templateId: null,
          createdAt: '2999-01-01T00:00:00.000Z',
          updatedAt: '2999-01-01T00:00:00.000Z',
        }))
        invitations.push(...created)
        return Response.json({ invitations: created, alreadyInvited: [] }, { status: 201 })
      }
      return Response.json({ invitations: invitations.filter((i) => i.eventId === eventId) })
    }
    if (url.startsWith('/api/events/')) {
      const id = url.slice('/api/events/'.length)
      // The events of others the user is going to can be read, not changed.
      const guestOf = attending.find((item) => item.id === id)
      if (guestOf && !init?.method) return Response.json(guestOf)
      const index = events.findIndex((item) => item.id === id)
      if (index === -1) return Response.json({ error: 'Event not found' }, { status: 404 })
      if (init?.method === 'PATCH') {
        events[index] = { ...events[index], ...(JSON.parse(init.body as string) as ApiEvent) }
      }
      if (init?.method === 'DELETE') {
        events.splice(index, 1)
        return new Response(null, { status: 204 })
      }
      return Response.json(events[index])
    }
    if (url === '/api/uploads' && init?.method === 'POST') {
      if (!user) return new Response(null, { status: 401 })
      return Response.json({ url: uploadedImageUrl }, { status: 201 })
    }
    if (url === '/api/auth/logout' && init?.method === 'POST') {
      return new Response(null, { status: 204 })
    }
    return new Response(null, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('App', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/')
    // What a guest's event form leaves behind while they sign in.
    sessionStorage.clear()
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    stubServer(null)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    // Only there in the tests that put them there: jsdom has no object URLs.
    Reflect.deleteProperty(URL, 'createObjectURL')
    Reflect.deleteProperty(URL, 'revokeObjectURL')
  })
  it('renders the events dashboard for a signed-in user', async () => {
    stubServer(ada)
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Events Dashboard' })).toBeTruthy()
    expect(screen.getByText('Ada Lovelace')).toBeTruthy()
    expect(screen.getByText('ada@example.com')).toBeTruthy()
  })

  it("lists the signed-in user's events from the API", async () => {
    const fetchMock = stubServer(ada, [springGala, gala])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    const loading = await screen.findByRole('status', { name: 'Loading your events' })
    expect(loading.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0)
    // The counters wait too, instead of showing 0 for a moment.
    const total = screen.getByRole('button', { name: /Total Events/ })
    expect(total.querySelector('[data-slot="skeleton"]')).toBeTruthy()
    expect(total.textContent).toBe('Total Events')

    const upcoming = (await screen.findByRole('heading', { name: 'Annual Holiday Gala' }))
      .parentElement!
    expect(fetchMock).toHaveBeenCalledWith('/api/events/all?page=1&pageSize=12')
    expect(screen.queryByRole('status')).toBeNull()
    expect(within(upcoming).getByText('Dec 05, 2999')).toBeTruthy()
    expect(within(upcoming).getByText('7:00 PM')).toBeTruthy()
    expect(within(upcoming).getByText('Grand Ballroom')).toBeTruthy()
    expect(within(upcoming).getByText('Admission Price: $50')).toBeTruthy()
    expect(within(upcoming).getByText('Capacity: 30')).toBeTruthy()

    const past = screen.getByRole('heading', { name: 'Spring Gala' }).parentElement!
    expect(within(past).getByText('Admission Price: Free')).toBeTruthy()
    expect(within(past).getByText('Capacity: No limit')).toBeTruthy()

    // The counters come from the server's counts.
    expect(screen.getByRole('button', { name: /Total Events/ }).textContent).toBe('2Total Events')
    expect(screen.getByRole('button', { name: /Upcoming/ }).textContent).toBe('1Upcoming')
    expect(screen.getByRole('button', { name: /Ongoing/ }).textContent).toBe('0Ongoing')
    expect(screen.getByRole('button', { name: /Completed/ }).textContent).toBe('1Completed')
    expect(screen.getByText('1-2').parentElement!.textContent).toBe('Showing 1-2 of 2 events')
  })

  it('asks the server for the events with the chosen status', async () => {
    const fetchMock = stubServer(ada, [springGala, gala])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    await screen.findByRole('heading', { name: 'Annual Holiday Gala' })

    fireEvent.click(screen.getByRole('button', { name: /Completed/ }))
    expect(await screen.findByRole('heading', { name: 'Completed Events' })).toBeTruthy()
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Annual Holiday Gala' })).toBeNull(),
    )
    expect(await screen.findByRole('heading', { name: 'Spring Gala' })).toBeTruthy()
    expect(fetchMock).toHaveBeenLastCalledWith('/api/events/all?page=1&pageSize=12&status=past')
    // The counters still count every event, not only the ones listed.
    expect(screen.getByRole('button', { name: /Total Events/ }).textContent).toBe('2Total Events')
    expect(screen.getByText('1-1').parentElement!.textContent).toBe('Showing 1-1 of 1 events')

    fireEvent.click(screen.getByRole('button', { name: /Total Events/ }))
    expect(await screen.findByRole('heading', { name: 'Annual Holiday Gala' })).toBeTruthy()
    expect(fetchMock).toHaveBeenLastCalledWith('/api/events/all?page=1&pageSize=12')
  })

  it('searches on the server once typing has paused', async () => {
    const fetchMock = stubServer(ada, [springGala, gala])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    await screen.findByRole('heading', { name: 'Annual Holiday Gala' })
    const requests = () =>
      fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/events/all?'))
    expect(requests()).toHaveLength(1)

    const input = screen.getByPlaceholderText('Search events...')
    fireEvent.change(input, { target: { value: 'spr' } })
    fireEvent.change(input, { target: { value: 'spring ' } })
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Annual Holiday Gala' })).toBeNull(),
    )
    expect(await screen.findByRole('heading', { name: 'Spring Gala' })).toBeTruthy()
    // One request for the finished text, trimmed: none for "spr" on the way.
    expect(requests()).toHaveLength(2)
    expect(fetchMock).toHaveBeenLastCalledWith('/api/events/all?page=1&pageSize=12&search=spring')

    fireEvent.change(input, { target: { value: 'nothing like this' } })
    expect(await screen.findByRole('heading', { name: 'No events found' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Total Events/ }).textContent).toBe('2Total Events')
    expect(screen.queryByText(/^Showing/)).toBeNull()
  })

  it('asks the server for one page at a time', async () => {
    const fetchMock = stubServer(ada, meetups(13))
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Meetup 12' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Meetup 13' })).toBeNull()
    expect(screen.getByRole('button', { name: /Total Events/ }).textContent).toBe('13Total Events')
    expect(screen.getByText('1-12').parentElement!.textContent).toBe('Showing 1-12 of 13 events')
    expect((screen.getByRole('button', { name: 'Previous' }) as HTMLButtonElement).disabled).toBe(
      true,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByRole('heading', { name: 'Meetup 13' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Meetup 12' })).toBeNull()
    expect(fetchMock).toHaveBeenLastCalledWith('/api/events/all?page=2&pageSize=12')
    expect(screen.getByText('13-13').parentElement!.textContent).toBe('Showing 13-13 of 13 events')
    expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true)

    // A new search starts again from the first page.
    fireEvent.change(screen.getByPlaceholderText('Search events...'), {
      target: { value: 'meetup 0' },
    })
    expect(await screen.findByRole('heading', { name: 'Meetup 09' })).toBeTruthy()
    expect(fetchMock).toHaveBeenLastCalledWith('/api/events/all?page=1&pageSize=12&search=meetup+0')
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
  })

  it('goes back to the last page when the page it asked for no longer exists', async () => {
    const events = meetups(13)
    const fetchMock = stubServer(ada, events)
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    await screen.findByRole('heading', { name: 'Meetup 12' })
    // The thirteenth event is gone by the time page 2 is asked for.
    events.pop()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() =>
      expect(fetchMock.mock.calls.map(([url]) => url).slice(-2)).toEqual([
        '/api/events/all?page=1&pageSize=12',
        '/api/events/all?page=2&pageSize=12',
      ]),
    )
    expect(await screen.findByRole('heading', { name: 'Meetup 12' })).toBeTruthy()
  })

  it('loads the details of an event from the API when it is opened', async () => {
    const events = [{ ...gala }]
    const fetchMock = stubServer(ada, events)
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    const card = await screen.findByRole('heading', { name: 'Annual Holiday Gala' })
    // Changed on the server after the list was loaded: the details page must not show the old text.
    events[0] = { ...gala, description: 'Now with fireworks.', maxGuests: 45 }
    fireEvent.click(card)

    const loading = screen.getByRole('status', { name: 'Loading the event' })
    expect(loading.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0)
    expect(screen.queryByText('Dinner, awards and dancing.')).toBeNull()

    expect(await screen.findByText('Now with fireworks.')).toBeTruthy()
    expect(fetchMock.mock.calls.some(([url]) => url === `/api/events/${gala.id}`)).toBe(true)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Annual Holiday Gala' })).toBeTruthy()
    expect(screen.getByText('45 Guests')).toBeTruthy()
    expect(screen.getByText('Dec 05, 2999')).toBeTruthy()
    // When it starts, and when it ends on that day.
    expect(screen.getByText('7:00 PM – 11:00 PM')).toBeTruthy()
    expect(screen.getByText('$50')).toBeTruthy()

    // Back in the list, the card has the fresh data too, without asking for the list again.
    fireEvent.click(screen.getByRole('button', { name: 'Back to Events' }))
    expect(screen.getByText('Capacity: 45')).toBeTruthy()
    expect(fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/events/all?'))).toHaveLength(
      1,
    )
  })

  it('asks for the details again every time an event is opened', async () => {
    const fetchMock = stubServer(ada, [gala])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    const details = () => fetchMock.mock.calls.filter(([url]) => url === `/api/events/${gala.id}`)

    fireEvent.click(await screen.findByRole('heading', { name: 'Annual Holiday Gala' }))
    await screen.findByText('Dinner, awards and dancing.')
    // Going to the edit form and back shows the same details without loading them again.
    fireEvent.click(screen.getByRole('button', { name: 'Edit Event' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Dinner, awards and dancing.')).toBeTruthy()
    expect(details()).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Back to Events' }))
    fireEvent.click(screen.getByRole('heading', { name: 'Annual Holiday Gala' }))
    expect(screen.getByRole('status', { name: 'Loading the event' })).toBeTruthy()
    await screen.findByText('Dinner, awards and dancing.')
    expect(details()).toHaveLength(2)
  })

  it('can be left while the details are still loading', async () => {
    const fetchMock = stubServer(ada, [gala])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    const card = await screen.findByRole('heading', { name: 'Annual Holiday Gala' })
    fetchMock.mockImplementationOnce(() => new Promise<Response>(() => {}))
    fireEvent.click(card)
    expect(screen.getByRole('status', { name: 'Loading the event' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back to Events' }))
    expect(screen.getByRole('heading', { name: 'All Events' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Annual Holiday Gala' })).toBeTruthy()
  })

  it('offers to try again when the details cannot be loaded', async () => {
    const fetchMock = stubServer(ada, [gala])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    const card = await screen.findByRole('heading', { name: 'Annual Holiday Gala' })
    fetchMock.mockImplementationOnce(async () => new Response(null, { status: 500 }))
    fireEvent.click(card)
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('heading', { name: 'Could not load this event' })).toBeTruthy()
    expect(screen.queryByText('Dinner, awards and dancing.')).toBeNull()

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(screen.getByRole('status', { name: 'Loading the event' })).toBeTruthy()
    expect(await screen.findByText('Dinner, awards and dancing.')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says so when the event was deleted in the meantime and reloads the list', async () => {
    const events = [gala, springGala]
    const fetchMock = stubServer(ada, events)
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    const card = await screen.findByRole('heading', { name: 'Annual Holiday Gala' })
    events.shift()
    fireEvent.click(card)
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('heading', { name: 'This event no longer exists' })).toBeTruthy()
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull()

    fireEvent.click(within(alert).getByRole('button', { name: 'Back to Events' }))
    expect(await screen.findByRole('heading', { name: 'Spring Gala' })).toBeTruthy()
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Annual Holiday Gala' })).toBeNull(),
    )
    expect(fetchMock.mock.calls.filter(([url]) => url.startsWith('/api/events/all?'))).toHaveLength(
      2,
    )
    expect(screen.getByRole('button', { name: /Total Events/ }).textContent).toBe('1Total Events')
  })

  /** The body of the last request of that method, as the server would read it. */
  const lastBody = (fetchMock: ReturnType<typeof stubServer>, method: string) => {
    const call = [...fetchMock.mock.calls].reverse().find(([, init]) => init?.method === method)!

    return {
      url: call[0],
      body: JSON.parse(call[1]!.body as string) as Record<string, unknown>,
    }
  }
  const field = (placeholder: string) => screen.getByPlaceholderText(placeholder)
  const type = (element: Element, value: string) => fireEvent.change(element, { target: { value } })

  it('gives a new event up with Cancel, back on the list with nothing saved', async () => {
    const fetchMock = stubServer(ada, [])
    window.history.replaceState({}, '', '/eventdashboard/my-events')
    render(<App />)
    await screen.findByRole('heading', { name: 'No events yet' })

    fireEvent.click(screen.getByText('Create Event'))
    type(field('Enter event title'), 'Launch Party')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // The list the form was opened from, and the form is gone.
    expect(window.location.pathname).toBe('/eventdashboard/my-events')
    expect(screen.queryByPlaceholderText('Enter event title')).toBeNull()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)

    // The next new event starts from an empty form.
    fireEvent.click(screen.getByText('Create Event'))
    expect(field('Enter event title')).toHaveProperty('value', '')
  })

  it('creates an event through the API and shows it in the list', async () => {
    const events: ApiEvent[] = []
    const fetchMock = stubServer(ada, events)
    window.history.replaceState({}, '', '/eventdashboard')
    const { container } = render(<App />)
    await screen.findByRole('heading', { name: 'No events yet' })

    fireEvent.click(screen.getByText('Create Event'))
    type(field('Enter event title'), ' Launch Party ')
    type(field('Tell guests about your event...'), 'Drinks and demos.')
    type(container.querySelector('input[type="date"]')!, '2999-03-04')
    type(container.querySelector('input[type="time"]')!, '18:30')
    type(field('Search for a city worldwide...'), 'HQ')
    type(screen.getByRole('combobox'), 'Workshop')
    // The image is a file from the user's device. jsdom cannot make the preview URL itself.
    const photo = new File(['image bytes'], 'launch.png', { type: 'image/png' })
    URL.createObjectURL = () => 'blob:launch'
    URL.revokeObjectURL = () => {}
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [photo] },
    })
    expect(screen.getByAltText('Event image preview')).toHaveProperty('src', 'blob:launch')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    type(field('e.g. 50'), '40')
    type(field('0 for free events'), '12.5')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    // "Public Event" starts ticked; this event is private.
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))

    expect(await screen.findByRole('heading', { name: 'Event Saved Successfully!' })).toBeTruthy()
    // Saving sends the file first, as it is...
    expect(fetchMock).toHaveBeenCalledWith('/api/uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: photo,
    })
    // ...and then the event.
    expect(lastBody(fetchMock, 'POST')).toEqual({
      url: '/api/events',
      body: {
        title: ' Launch Party ',
        description: 'Drinks and demos.',
        location: 'HQ',
        eventType: 'Workshop',
        startsAt: local(2999, 2, 4, 18, 30),
        // The form was given no end time.
        endsAt: null,
        // The address the upload was stored at, not the file and not its preview.
        imageUrl: uploadedImageUrl,
        maxGuests: 40,
        admissionPrice: 12.5,
        actualRevenue: null,
        cost: null,
        isPublic: false,
        rsvpEnabled: true,
      },
    })

    // The new event's own page is what comes next, at once and without a loading placeholder,
    // so the event does not have to be looked for in the list.
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Launch Party' })).toBeTruthy()
    expect(screen.queryByRole('status', { name: 'Loading the event' })).toBeNull()
    expect(screen.getByText('Drinks and demos.')).toBeTruthy()
    expect(screen.getByText('40 Guests')).toBeTruthy()
    expect(screen.getByText('$12.5')).toBeTruthy()

    // Going back leads to My Events, where the event the user just made is listed.
    fireEvent.click(screen.getByRole('button', { name: 'Back to Events' }))
    expect(screen.getByRole('heading', { level: 2, name: 'My Events' })).toBeTruthy()
    const card = (await screen.findByRole('heading', { name: 'Launch Party' })).parentElement!
    expect(within(card).getByText('Mar 04, 2999')).toBeTruthy()
    expect(within(card).getByText('Capacity: 40')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/events?page=1&pageSize=12&isSample=false')

    // The dashboard has it too, and counts it.
    fireEvent.click(screen.getByText('Dashboard'))
    expect(await screen.findByRole('heading', { name: 'Launch Party' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Total Events/ }).textContent).toBe('1Total Events')
  })

  /** Fills in the create-event form up to its guests step, with `guests` (emails) on the list. */
  const startEventWithGuests = async (container: HTMLElement, guests: string[]) => {
    await screen.findByRole('heading', { name: 'No events yet' })
    fireEvent.click(screen.getByText('Create Event'))
    type(field('Enter event title'), 'Launch Party')
    type(container.querySelector('input[type="date"]')!, '2999-03-04')
    type(container.querySelector('input[type="time"]')!, '18:30')
    type(field('Search for a city worldwide...'), 'HQ')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    type(field('e.g. 50'), '40')
    type(field('0 for free events'), '0')
    for (const email of guests) {
      fireEvent.click(screen.getByRole('button', { name: 'Invite guest' }))
      const dialog = screen.getByRole('dialog', { name: 'Invite a guest' })
      type(within(dialog).getByLabelText('Email'), email)
      fireEvent.click(within(dialog).getByRole('button', { name: 'Add guest' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
  }

  it('invites the guests of a new event once it is saved, and shows them on its page', async () => {
    const fetchMock = stubServer(ada, [])
    window.history.replaceState({}, '', '/eventdashboard')
    const { container } = render(<App />)
    await startEventWithGuests(container, ['grace@example.com', 'alan@example.com'])

    // Nothing is sent while the form is being filled in.
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/invitations'))).toBe(false)
    expect(screen.getByText('2 to invite')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByText('Saving the event emails an invitation to 2 guests.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))

    const saved = await screen.findByRole('dialog', { name: 'Event Saved Successfully!' })
    expect(within(saved).getByText('2 guests were emailed an invitation.')).toBeTruthy()
    // The event first, without the guests in it, and then the guests of that event.
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')
    expect(posts.map(([url]) => url)).toEqual([
      '/api/events',
      '/api/events/11111111-1111-4111-8111-000000000001/invitations',
    ])
    expect(JSON.parse(posts[0]![1]!.body as string)).not.toHaveProperty('invitedGuests')
    expect(JSON.parse(posts[1]![1]!.body as string)).toEqual({
      guests: [
        { email: 'grace@example.com', firstName: null, lastName: null, phone: null },
        { email: 'alan@example.com', firstName: null, lastName: null, phone: null },
      ],
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })

    fireEvent.click(within(saved).getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Attendees' }))
    expect(await screen.findByText('2 Total')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove grace@example.com' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove alan@example.com' })).toBeTruthy()
  })

  it('keeps the host off the guest list of their own event', async () => {
    const fetchMock = stubServer(ada, [])
    window.history.replaceState({}, '', '/eventdashboard')
    const { container } = render(<App />)
    await startEventWithGuests(container, [])
    fireEvent.click(screen.getByRole('button', { name: 'Invite guest' }))
    const dialog = screen.getByRole('dialog', { name: 'Invite a guest' })
    type(within(dialog).getByLabelText('Email'), ada.email)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add guest' }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'That is your own email address. You are hosting this event, so you cannot invite yourself.',
    )
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/invitations'))).toBe(false)
  })

  it('leaves the host out of a guest list that was filled in before they signed in', async () => {
    // The guest demo cannot know who will sign in, so the list may hold the host themselves.
    await saveEventDraft(
      {
        title: 'Launch Party',
        description: '',
        date: '2999-03-04',
        time: '18:30',
        location: 'HQ',
        eventType: 'Workshop',
        invitedGuests: [
          { firstName: 'Ada', lastName: '', email: ada.email, phone: '' },
          { firstName: 'Grace', lastName: '', email: 'grace@example.com', phone: '' },
        ],
      },
      null,
    )
    const fetchMock = stubServer(ada, [])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Save Event' }))

    const saved = await screen.findByRole('dialog', { name: 'Event Saved Successfully!' })
    expect(
      within(saved).getByText(
        '1 guest was emailed an invitation. Your own email address was left out: you are the host.',
      ),
    ).toBeTruthy()
    const invited = fetchMock.mock.calls.find(([url]) => url.endsWith('/invitations'))!
    expect(JSON.parse(invited[1]!.body as string).guests).toEqual([
      { email: 'grace@example.com', firstName: 'Grace', lastName: null, phone: null },
    ])
  })

  it('says so when the guests of a new event are invited but could not be emailed', async () => {
    stubServer(ada, [], { emailsFail: true })
    window.history.replaceState({}, '', '/eventdashboard')
    const { container } = render(<App />)
    await startEventWithGuests(container, ['grace@example.com'])
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))

    const saved = await screen.findByRole('dialog', { name: 'Event Saved Successfully!' })
    expect(
      within(saved).getByText(
        '1 guest is invited, but the emails could not be sent. Send them again from the Attendees section of the event.',
      ),
    ).toBeTruthy()
    fireEvent.click(within(saved).getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Attendees' }))
    expect(await screen.findByText('Email not sent')).toBeTruthy()
  })

  it('still saves the event, once, when its guests cannot be invited', async () => {
    const events: ApiEvent[] = []
    stubServer(ada, events, { invitingFails: true })
    window.history.replaceState({}, '', '/eventdashboard')
    const { container } = render(<App />)
    await startEventWithGuests(container, ['grace@example.com'])
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))

    const saved = await screen.findByRole('dialog', { name: 'Event Saved Successfully!' })
    expect(
      within(saved).getByText(
        'The event is saved, but its guests could not be invited. Invite them again from the Attendees section of the event.',
      ),
    ).toBeTruthy()
    // The form is gone, so there is no second Save that would create the event again.
    expect(screen.queryByText('The event was not saved:')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Save Event' })).toBeNull()
    expect(events).toHaveLength(1)
  })

  it('lists only the events the user created under My Events', async () => {
    // Two sample events from the server's seed, and one the user made.
    const fetchMock = stubServer(ada, [
      { ...springGala, isSample: true },
      { ...gala, isSample: true },
      ...meetups(1),
    ])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    // The dashboard has all three.
    await screen.findByRole('heading', { name: 'Annual Holiday Gala' })
    expect(screen.getByRole('heading', { name: 'Meetup 01' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Total Events/ }).textContent).toBe('3Total Events')
    // A status picked on the dashboard does not carry over: My Events has no cards to undo it.
    fireEvent.click(screen.getByRole('button', { name: /Completed/ }))
    await screen.findByRole('heading', { name: 'Completed Events' })

    fireEvent.click(screen.getByText('My Events'))
    expect(screen.getByRole('heading', { level: 2, name: 'My Events' })).toBeTruthy()
    expect(await screen.findByRole('heading', { name: 'Meetup 01' })).toBeTruthy()
    expect(fetchMock).toHaveBeenLastCalledWith('/api/events?page=1&pageSize=12&isSample=false')
    expect(screen.queryByRole('heading', { name: 'Annual Holiday Gala' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Spring Gala' })).toBeNull()
    expect(screen.getByText('1-1').parentElement!.textContent).toBe('Showing 1-1 of 1 events')
    expect(screen.queryByRole('button', { name: /Total Events/ })).toBeNull()
    expect(screen.getByPlaceholderText('Search events...')).toBeTruthy()

    // An event opened from here goes back to here.
    fireEvent.click(screen.getByRole('heading', { name: 'Meetup 01' }))
    await screen.findByRole('heading', { level: 1, name: 'Meetup 01' })
    fireEvent.click(screen.getByRole('button', { name: 'Back to Events' }))
    expect(screen.getByRole('heading', { level: 2, name: 'My Events' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Meetup 01' })).toBeTruthy()

    // The dashboard still has everything.
    fireEvent.click(screen.getByText('Dashboard'))
    expect(await screen.findByRole('heading', { name: 'Annual Holiday Gala' })).toBeTruthy()
    expect(fetchMock).toHaveBeenLastCalledWith('/api/events/all?page=1&pageSize=12')
  })

  it('says so under My Events when the user has only sample events', async () => {
    stubServer(ada, [{ ...gala, isSample: true }])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    await screen.findByRole('heading', { name: 'Annual Holiday Gala' })
    fireEvent.click(screen.getByText('My Events'))
    expect(await screen.findByRole('heading', { name: 'No events yet' })).toBeTruthy()
    expect(screen.getByText('Events you create will show up here.')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Annual Holiday Gala' })).toBeNull()
  })

  it('keeps the form open and says why when the server refuses an event', async () => {
    const events: ApiEvent[] = []
    const fetchMock = stubServer(ada, events)
    window.history.replaceState({}, '', '/eventdashboard')
    const { container } = render(<App />)
    await screen.findByRole('heading', { name: 'No events yet' })
    fireEvent.click(screen.getByText('Create Event'))
    type(field('Enter event title'), 'Launch Party')
    type(container.querySelector('input[type="date"]')!, '2999-03-04')
    type(container.querySelector('input[type="time"]')!, '18:30')
    type(field('Search for a city worldwide...'), 'HQ')
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))

    fetchMock.mockImplementationOnce(async () =>
      Response.json(
        {
          error: 'Validation failed',
          details: ['imageUrl must be an http or https URL', 'title cannot be empty'],
        },
        { status: 400 },
      ),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('imageUrl must be an http or https URL')).toBeTruthy()
    expect(within(alert).getByText('title cannot be empty')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Event Saved Successfully!' })).toBeNull()
    expect(events).toHaveLength(0)

    // Nothing typed was lost, and saving again works.
    const save = screen.getByRole('button', { name: 'Save Event' }) as HTMLButtonElement
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    expect(await screen.findByRole('heading', { name: 'Event Saved Successfully!' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(events.map((event) => event.title)).toEqual(['Launch Party'])
    // The capacity and price were left empty.
    expect(lastBody(fetchMock, 'POST').body).toMatchObject({
      maxGuests: null,
      admissionPrice: null,
    })
  })

  it('says so when an event cannot be saved because the server is unreachable', async () => {
    const fetchMock = stubServer(ada, [{ ...gala }])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    fireEvent.click(await screen.findByRole('heading', { name: 'Annual Holiday Gala' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Event' }))
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Could not save the event. Check your connection and try again.',
    )
    expect(screen.getByRole('heading', { name: 'Edit Event' })).toBeTruthy()
  })

  it('fills the edit form from the event and saves the changes through the API', async () => {
    const events = [{ ...gala }]
    const fetchMock = stubServer(ada, events)
    window.history.replaceState({}, '', '/eventdashboard')
    const { container } = render(<App />)
    fireEvent.click(await screen.findByRole('heading', { name: 'Annual Holiday Gala' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Event' }))

    const value = (element: Element) => (element as HTMLInputElement).value
    expect(value(field('Enter event title'))).toBe('Annual Holiday Gala')
    expect(value(field('Tell guests about your event...'))).toBe('Dinner, awards and dancing.')
    expect(value(container.querySelector('input[type="date"]')!)).toBe('2999-12-05')
    expect(value(container.querySelector('input[type="time"]')!)).toBe('19:00')
    expect(value(field('Search for a city worldwide...'))).toBe('Grand Ballroom')
    expect(value(screen.getByRole('combobox'))).toBe('Social')
    expect(screen.getByAltText('Event image preview')).toHaveProperty(
      'src',
      'https://images.example.com/gala.png',
    )

    type(field('Enter event title'), 'Winter Gala')
    type(container.querySelector('input[type="date"]')!, '2999-12-06')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(value(field('e.g. 50'))).toBe('30')
    expect(value(field('0 for free events'))).toBe('50')
    type(field('e.g. 50'), '45')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    const [isPublic, rsvpEnabled] = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect([isPublic.checked, rsvpEnabled.checked]).toEqual([false, true])
    fireEvent.click(rsvpEnabled)
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))

    expect(await screen.findByRole('heading', { name: 'Event Saved Successfully!' })).toBeTruthy()
    expect(lastBody(fetchMock, 'PATCH')).toEqual({
      url: `/api/events/${gala.id}`,
      body: {
        title: 'Winter Gala',
        description: 'Dinner, awards and dancing.',
        location: 'Grand Ballroom',
        eventType: 'Social',
        startsAt: local(2999, 11, 6, 19, 0),
        // The end moved with the start in the form: the event keeps its four hours.
        endsAt: local(2999, 11, 6, 23, 0),
        imageUrl: 'https://images.example.com/gala.png',
        maxGuests: 45,
        admissionPrice: 50,
        actualRevenue: null,
        cost: null,
        isPublic: false,
        rsvpEnabled: false,
      },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    const card = (await screen.findByRole('heading', { name: 'Winter Gala' })).parentElement!
    expect(within(card).getByText('Dec 06, 2999')).toBeTruthy()
    expect(within(card).getByText('Capacity: 45')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Annual Holiday Gala' })).toBeNull()
  })

  it('deletes an event through the API once that is confirmed', async () => {
    const events = [gala, springGala]
    const fetchMock = stubServer(ada, events)
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    const deletes = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE')
    fireEvent.click(await screen.findByRole('heading', { name: 'Annual Holiday Gala' }))

    // Changing one's mind deletes nothing.
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    let dialog = screen.getByRole('dialog', { name: 'Delete this event?' })
    expect(dialog.textContent).toContain('“Annual Holiday Gala” and its guest list')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(deletes()).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    dialog = screen.getByRole('dialog', { name: 'Delete this event?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete event' }))

    // Back on the list, loaded again without the event.
    expect(await screen.findByRole('heading', { name: 'Spring Gala' })).toBeTruthy()
    expect(deletes()).toEqual([[`/api/events/${gala.id}`, { method: 'DELETE' }]])
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('heading', { name: 'Annual Holiday Gala' })).toBeNull()
    expect(screen.getByRole('button', { name: /Total Events/ }).textContent).toBe('1Total Events')
    expect(events.map((event) => event.title)).toEqual(['Spring Gala'])
  })

  it('keeps the event and says why when it cannot be deleted', async () => {
    const events = [gala]
    const fetchMock = stubServer(ada, events)
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    fireEvent.click(await screen.findByRole('heading', { name: 'Annual Holiday Gala' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete this event?' })
    fetchMock.mockImplementationOnce(async () =>
      Response.json({ error: 'Only the host of this event can do that' }, { status: 403 }),
    )
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete event' }))
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Only the host of this event can do that',
    )
    expect(events).toHaveLength(1)
    // The confirmation can be used again, and the event is still on screen behind it.
    const confirm = within(dialog).getByRole('button', { name: 'Delete event' })
    expect((confirm as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('heading', { level: 1, name: 'Annual Holiday Gala' })).toBeTruthy()
  })

  it('says so when the user has no events yet', async () => {
    stubServer(ada, [])
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'No events yet' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Total Events/ }).textContent).toContain('0')
  })

  it('offers to try again when the events cannot be loaded', async () => {
    const fetchMock = stubServer(ada, [gala])
    fetchMock.mockImplementationOnce(async () => Response.json({ user: ada }))
    fetchMock.mockImplementationOnce(async () => new Response(null, { status: 500 }))
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByRole('heading', { name: 'Could not load your events' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'No events yet' })).toBeNull()
    expect(screen.getByRole('button', { name: /Total Events/ }).textContent).toBe('–Total Events')

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Annual Holiday Gala' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('asks a visitor to sign in instead of showing the dashboard', async () => {
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sign in to open your dashboard' }),
    ).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Events Dashboard' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Continue with GitHub' }).getAttribute('href')).toBe(
      '/api/auth/github?returnTo=%2Feventdashboard',
    )
    expect(screen.getByRole('link', { name: 'Continue with Google' }).getAttribute('href')).toBe(
      '/api/auth/google?returnTo=%2Feventdashboard',
    )
    fireEvent.click(screen.getByRole('link', { name: 'Back to home' }))
    expect(window.location.pathname).toBe('/')
  })

  it('shows neither the dashboard nor the sign-in prompt until the server has answered', async () => {
    let answer!: (response: Response) => void
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    )
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    expect(screen.getByRole('status', { name: 'Checking whether you are signed in' })).toBeTruthy()
    expect(screen.queryByRole('heading')).toBeNull()
    answer(Response.json({ user: ada }))
    expect(await screen.findByRole('heading', { name: 'Events Dashboard' })).toBeTruthy()
  })

  it('logs out of the dashboard and goes back to the homepage', async () => {
    const fetchMock = stubServer(ada)
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('button', { name: 'Sign In' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' })
    expect(window.location.pathname).toBe('/')
  })

  it('stays on the dashboard when the logout request fails', async () => {
    const fetchMock = stubServer(ada)
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    const logout = await screen.findByRole('button', { name: 'Log out' })
    await screen.findByRole('heading', { name: 'No events yet' })
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fireEvent.click(logout)
    await waitFor(() =>
      expect(fetchMock).toHaveBeenLastCalledWith('/api/auth/logout', { method: 'POST' }),
    )
    expect(screen.getByRole('heading', { name: 'Events Dashboard' })).toBeTruthy()
    expect(window.location.pathname).toBe('/eventdashboard')
  })

  it('opens the dashboard from the homepage without asking the server again', async () => {
    const fetchMock = stubServer(ada)
    render(<App />)
    fireEvent.click(await screen.findByRole('link', { name: 'Dashboard' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Events Dashboard' })).toBeTruthy()
    await screen.findByRole('heading', { name: 'No events yet' })
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/auth/me',
      '/api/events/all?page=1&pageSize=12',
    ])
  })

  /** Walks the create-event form from its first step to its last, picking `photo` on the way. */
  const fillInLaunchParty = (container: HTMLElement, photo: File) => {
    type(field('Enter event title'), 'Launch Party')
    type(field('Tell guests about your event...'), 'Drinks and demos.')
    type(container.querySelector('input[type="date"]')!, '2999-03-04')
    type(container.querySelector('input[type="time"]')!, '18:30')
    type(field('Search for a city worldwide...'), 'HQ')
    type(screen.getByRole('combobox'), 'Workshop')
    fireEvent.change(container.querySelector('input[type="file"]')!, {
      target: { files: [photo] },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    type(field('e.g. 50'), '40')
    type(field('0 for free events'), '12.5')
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    // "Public Event" starts ticked; this event is private.
    fireEvent.click(screen.getAllByRole('checkbox')[0])
  }
  const draftNotice = 'Your event is right where you left it.'

  it('takes a visitor who tries the demo to the create-event form of the dashboard', async () => {
    const fetchMock = stubServer(null)
    render(<App />)
    expect(screen.getByRole('link', { name: 'Try Guest Demo' }).getAttribute('href')).toBe('/demo')
    // The header has no demo button of its own.
    expect(within(screen.getByRole('banner')).queryByText(/Try Demo/)).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'Try Demo — Guest' }))

    expect(await screen.findByRole('heading', { level: 2, name: 'Create Event' })).toBeTruthy()
    expect(window.location.pathname).toBe('/demo')
    expect(screen.getByRole('heading', { level: 1, name: 'Events Dashboard' })).toBeTruthy()
    // A guest has no events and no account: the navigation and the profile are not there.
    for (const page of ['Dashboard', 'My Events', 'Email Templates', 'Analytics']) {
      expect(screen.queryByText(page)).toBeNull()
    }
    expect(screen.queryByRole('button', { name: 'Open navigation' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    // Nothing is asked of the server that needs a login.
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me'])

    fireEvent.click(screen.getByRole('link', { name: 'Back to home' }))
    expect(window.location.pathname).toBe('/')
  })

  it('asks a guest to sign in instead of saving, and has their event ready to save afterwards', async () => {
    vi.stubGlobal('indexedDB', fakeIndexedDB())
    URL.createObjectURL = () => 'blob:launch'
    URL.revokeObjectURL = () => {}
    const guestFetch = stubServer(null)
    window.history.replaceState({}, '', '/demo')
    const guest = render(<App />)
    await screen.findByRole('heading', { name: 'Create Event' })
    fillInLaunchParty(
      guest.container,
      new File(['image bytes'], 'launch.png', { type: 'image/png' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))

    // The same dialog as "Sign In" on the homepage, which leads on to the dashboard.
    const dialog = await screen.findByRole('dialog', { name: 'Welcome to EventAI' })
    expect(dialog.textContent).toContain('Everything you filled in will be waiting for you.')
    expect(
      within(dialog).getByRole('link', { name: 'Continue with GitHub' }).getAttribute('href'),
    ).toBe('/api/auth/github?returnTo=%2Feventdashboard')
    expect(
      within(dialog).getByRole('link', { name: 'Continue with Google' }).getAttribute('href'),
    ).toBe('/api/auth/google?returnTo=%2Feventdashboard')
    // Nothing was uploaded or saved, and no success is claimed.
    expect(guestFetch.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me'])
    expect(screen.queryByRole('heading', { name: 'Event Saved Successfully!' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()

    // Logging in is a full-page trip: the app starts afresh on the dashboard, signed in.
    guest.unmount()
    const events: ApiEvent[] = []
    const fetchMock = stubServer(ada, events)
    window.history.replaceState({}, '', '/eventdashboard')
    const { container } = render(<App />)

    // The form is open on its last step, with the choices made there...
    expect(await screen.findByText(draftNotice)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy()
    expect(screen.getAllByRole<HTMLInputElement>('checkbox').map((box) => box.checked)).toEqual([
      false,
      true,
    ])
    // ...and everything from the steps before it, the picture included.
    const value = (element: Element) => (element as HTMLInputElement).value
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    expect(value(field('e.g. 50'))).toBe('40')
    expect(value(field('0 for free events'))).toBe('12.5')
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    expect(value(field('Enter event title'))).toBe('Launch Party')
    expect(value(field('Tell guests about your event...'))).toBe('Drinks and demos.')
    expect(value(container.querySelector('input[type="date"]')!)).toBe('2999-03-04')
    expect(value(container.querySelector('input[type="time"]')!)).toBe('18:30')
    expect(value(field('Search for a city worldwide...'))).toBe('HQ')
    expect(value(screen.getByRole('combobox'))).toBe('Workshop')
    expect(await screen.findByAltText('Event image preview')).toHaveProperty('src', 'blob:launch')
    // Nothing is saved until the user says so.
    expect(events).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))
    expect(await screen.findByRole('heading', { name: 'Event Saved Successfully!' })).toBeTruthy()
    const upload = fetchMock.mock.calls.find(([url]) => url === '/api/uploads')![1]!
    expect(upload.headers).toEqual({ 'Content-Type': 'image/png' })
    expect((upload.body as File).name).toBe('launch.png')
    expect(await (upload.body as File).text()).toBe('image bytes')
    expect(lastBody(fetchMock, 'POST')).toEqual({
      url: '/api/events',
      body: {
        title: 'Launch Party',
        description: 'Drinks and demos.',
        location: 'HQ',
        eventType: 'Workshop',
        startsAt: local(2999, 2, 4, 18, 30),
        // The form was given no end time.
        endsAt: null,
        imageUrl: uploadedImageUrl,
        maxGuests: 40,
        admissionPrice: 12.5,
        actualRevenue: null,
        cost: null,
        isPublic: false,
        rsvpEnabled: true,
      },
    })

    // The draft has served its purpose: the next event starts from an empty form.
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Launch Party' })).toBeTruthy()
    expect(sessionStorage.length).toBe(0)
    fireEvent.click(screen.getByText('Create Event'))
    expect(value(field('Enter event title'))).toBe('')
    expect(screen.queryByText(draftNotice)).toBeNull()
  })

  it('lets go of a draft when the user leaves its form on the dashboard', async () => {
    await saveEventDraft(
      { title: 'Launch Party', description: '', date: '', time: '', location: '', eventType: '' },
      null,
    )
    stubServer(ada)
    window.history.replaceState({}, '', '/eventdashboard')
    render(<App />)
    expect(await screen.findByText(draftNotice)).toBeTruthy()

    fireEvent.click(screen.getByText('My Events'))
    expect(sessionStorage.length).toBe(0)
    fireEvent.click(screen.getByText('Create Event'))
    expect(screen.queryByText(draftNotice)).toBeNull()
    expect((field('Enter event title') as HTMLInputElement).value).toBe('')
  })

  it('fills the form in again for a guest who comes back without having signed in', async () => {
    window.history.replaceState({}, '', '/demo')
    const first = render(<App />)
    await screen.findByRole('heading', { name: 'Create Event' })
    URL.createObjectURL = () => 'blob:launch'
    URL.revokeObjectURL = () => {}
    fillInLaunchParty(
      first.container,
      new File(['image bytes'], 'launch.png', { type: 'image/png' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))
    await screen.findByRole('dialog', { name: 'Welcome to EventAI' })

    // Back from the GitHub or Google page, or a reload: still a guest, on the demo.
    first.unmount()
    render(<App />)
    expect(await screen.findByText(draftNotice)).toBeTruthy()
    // jsdom stores no files, as a browser may refuse to: the picture is asked for again.
    expect(screen.getByRole('status').textContent).toContain('Its picture could not be kept')
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }))
    expect((field('Enter event title') as HTMLInputElement).value).toBe('Launch Party')
    // Saving still asks for a login.
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save Event' }))
    const dialog = await screen.findByRole('dialog', { name: 'Welcome to EventAI' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Cancelling gives the event up and goes back to the homepage.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(window.location.pathname).toBe('/')
    expect(sessionStorage.length).toBe(0)
  })

  it('sends a signed-in user who opens the demo to their own dashboard', async () => {
    stubServer(ada)
    window.history.replaceState({}, '', '/demo')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'No events yet' })).toBeTruthy()
    expect(window.location.pathname).toBe('/eventdashboard')
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy()
  })

  it('shows neither the demo nor the dashboard until the server has said who is signed in', async () => {
    let answer!: (response: Response) => void
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    )
    window.history.replaceState({}, '', '/demo')
    render(<App />)
    expect(screen.getByRole('status', { name: 'Checking whether you are signed in' })).toBeTruthy()
    expect(screen.queryByRole('heading')).toBeNull()
    answer(Response.json({ user: null }))
    expect(await screen.findByRole('heading', { name: 'Create Event' })).toBeTruthy()
  })

  it('leads a guest whose sign-in failed on to the dashboard, where their event waits', async () => {
    await saveEventDraft(
      { title: 'Launch Party', description: '', date: '', time: '', location: '', eventType: '' },
      null,
    )
    // The server sends every failed login to the homepage.
    window.history.replaceState({}, '', '/?authError=access_denied')
    render(<App />)
    const dialog = screen.getByRole('dialog', { name: 'Welcome to EventAI' })
    expect(within(dialog).getByRole('alert').textContent).toBe('The sign-in was cancelled.')
    expect(
      within(dialog).getByRole('link', { name: 'Continue with GitHub' }).getAttribute('href'),
    ).toBe('/api/auth/github?returnTo=%2Feventdashboard')
    expect(
      within(dialog).getByRole('link', { name: 'Continue with Google' }).getAttribute('href'),
    ).toBe('/api/auth/google?returnTo=%2Feventdashboard')
  })

  it('renders the homepage sections', () => {
    render(<App />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Full event hype.')
    expect(screen.getByRole('heading', { name: 'How it works' })).toBeTruthy()
  })

  it('opens mobile navigation and closes it after navigating', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Toggle navigation' }))
    const navigation = screen.getByRole('dialog', { name: 'EventAI' })
    fireEvent.click(within(navigation).getByRole('link', { name: 'Features' }))
    expect(window.location.hash).toBe('#features')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('offers GitHub and Google sign-in that lead from the landing page to the dashboard', async () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }))
    const dialog = screen.getByRole('dialog', { name: 'Welcome to EventAI' })
    expect(
      within(dialog).getByRole('link', { name: 'Continue with GitHub' }).getAttribute('href'),
    ).toBe('/api/auth/github?returnTo=%2Feventdashboard')
    expect(
      within(dialog).getByRole('link', { name: 'Continue with Google' }).getAttribute('href'),
    ).toBe('/api/auth/google?returnTo=%2Feventdashboard')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('sends the user back to the event page they signed in from', () => {
    window.history.replaceState({}, '', '/events/ai?ref=share#details')
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }))
    expect(screen.getByRole('link', { name: 'Continue with GitHub' }).getAttribute('href')).toBe(
      '/api/auth/github?returnTo=%2Fevents%2Fai%3Fref%3Dshare%23details',
    )
    expect(screen.getByRole('link', { name: 'Continue with Google' }).getAttribute('href')).toBe(
      '/api/auth/google?returnTo=%2Fevents%2Fai%3Fref%3Dshare%23details',
    )
  })

  it('shows who is signed in instead of the sign-in buttons', async () => {
    stubServer(ada)
    render(<App />)
    expect(await screen.findByRole('img', { name: 'Signed in as Ada Lovelace' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Sign In' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sign in to your account' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Sign In \/ Register/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Go to dashboard' }).getAttribute('href')).toBe(
      '/eventdashboard',
    )
    expect(screen.getByRole('link', { name: 'Dashboard' }).getAttribute('href')).toBe(
      '/eventdashboard',
    )
    expect(screen.getByRole('link', { name: 'Create an event' }).getAttribute('href')).toBe(
      '/eventdashboard',
    )
  })

  it('offers no way into the dashboard to a visitor and asks them to sign in to host', async () => {
    render(<App />)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Sign In' }).className).not.toContain('invisible'),
    )
    expect(screen.queryByRole('link', { name: 'Dashboard' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Go to dashboard' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Create an event' }))
    expect(screen.getByRole('dialog', { name: 'Welcome to EventAI' })).toBeTruthy()
  })

  it('explains a failed sign-in and offers to try again', async () => {
    window.history.replaceState({}, '', '/?authError=access_denied')
    render(<App />)
    const dialog = screen.getByRole('dialog', { name: 'Welcome to EventAI' })
    expect(within(dialog).getByRole('alert').textContent).toBe('The sign-in was cancelled.')
    // The code is taken out of the URL, so the next attempt does not come back to it.
    await waitFor(() => expect(window.location.search).toBe(''))
    expect(
      within(dialog).getByRole('link', { name: 'Continue with GitHub' }).getAttribute('href'),
    ).toBe('/api/auth/github?returnTo=%2Feventdashboard')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('offers Dashboard in the mobile navigation', async () => {
    stubServer(ada)
    render(<App />)
    await screen.findByRole('img', { name: 'Signed in as Ada Lovelace' })
    fireEvent.click(screen.getByRole('button', { name: 'Toggle navigation' }))
    const navigation = screen.getByRole('dialog', { name: 'EventAI' })
    fireEvent.click(within(navigation).getByRole('link', { name: 'Dashboard' }))
    expect(window.location.pathname).toBe('/eventdashboard')
  })

  it('logs out and goes back to the sign-in buttons', async () => {
    const fetchMock = stubServer(ada)
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('button', { name: 'Sign In' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' })
    expect(screen.queryByRole('img', { name: /Signed in as/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Sign In \/ Register/ })).toBeTruthy()
  })

  it('offers Log out in the mobile navigation', async () => {
    stubServer(ada)
    render(<App />)
    await screen.findByRole('img', { name: 'Signed in as Ada Lovelace' })
    fireEvent.click(screen.getByRole('button', { name: 'Toggle navigation' }))
    const navigation = screen.getByRole('dialog', { name: 'EventAI' })
    fireEvent.click(within(navigation).getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('button', { name: 'Sign In' })).toBeTruthy()
  })

  it('stays signed in when the logout request fails', async () => {
    const fetchMock = stubServer(ada)
    render(<App />)
    const logout = await screen.findByRole('button', { name: 'Log out' })
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }))
    fireEvent.click(logout)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy()
  })

  it('shows the sign-in buttons when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    render(<App />)
    const signIn = await screen.findByRole('button', { name: 'Sign In' })
    await waitFor(() => expect(signIn.className).not.toContain('invisible'))
  })

  it('hides the sign-in buttons until the server has answered', async () => {
    let answer!: (response: Response) => void
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    )
    render(<App />)
    const signIn = screen.getByRole('button', { name: 'Sign In' })
    expect(signIn.className).toContain('invisible')
    answer(Response.json({ user: null }))
    await waitFor(() => expect(signIn.className).not.toContain('invisible'))
  })

  it.each(['/', '/events', '/events/ai', '/events/missing', '/missing'])(
    'keeps the official repository link in the footer on %s',
    (path) => {
      window.history.replaceState({}, '', path)
      render(<App />)
      const footer = screen.getByRole('contentinfo')
      expect(
        within(footer).getByRole('link', { name: 'GitHub repository' }).getAttribute('href'),
      ).toBe('https://github.com/chingu-voyages/V63-tier3-team-34')
    },
  )

  it('confirms and cancels an event RSVP', () => {
    render(<App />)
    const button = screen.getAllByRole('button', { name: '1-Tap RSVP' })[1]
    fireEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('false')
  })

  it('changes the demo location', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: /Miami, FL/ }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Miami Beach' }))
    expect(screen.getByRole('button', { name: /Miami Beach, FL/ })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('supports the guest demo RSVP', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Live Demo' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Try 1-Tap RSVP' }))
    expect(within(dialog).getByRole('button', { name: /RSVP confirmed/ })).toBeTruthy()
  })

  it('navigates to the events page and opens event details', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('link', { name: 'View all events' }))
    expect(window.location.pathname).toBe('/events')
    expect(screen.getByRole('heading', { level: 1, name: 'All events in Miami' })).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Miami AI Founders & Web3 Demo Night' }))
    expect(window.location.pathname).toBe('/events/ai')
    expect(
      screen.getByRole('heading', { level: 1, name: 'Miami AI Founders & Web3 Demo Night' }),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '1-Tap RSVP' }))
    fireEvent.click(screen.getByRole('link', { name: 'All events' }))
    expect(screen.getByRole('button', { name: 'Going' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('opens event details directly and handles unknown event IDs', () => {
    window.history.replaceState({}, '', '/events/missing')
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Event not found' })).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Browse all events' }))
    expect(screen.getByRole('heading', { name: 'All events in Miami' })).toBeTruthy()
  })

  it('keeps RSVP clicks on the homepage instead of opening details', () => {
    render(<App />)
    fireEvent.click(screen.getAllByRole('button', { name: '1-Tap RSVP' })[1])
    expect(window.location.pathname).toBe('/')
    fireEvent.click(screen.getByRole('link', { name: 'Miami AI Founders & Web3 Demo Night' }))
    expect(screen.getByRole('button', { name: 'You’re going!' })).toBeTruthy()
  })

  describe('each page of the dashboard has its own URL', () => {
    const path = () => window.location.pathname
    const publicGala: ApiEvent = { ...gala, isPublic: true }

    it('changes the URL with the sidebar, and opens the page of a URL', async () => {
      const fetchMock = stubServer(ada, [gala])
      window.history.replaceState({}, '', '/eventdashboard')
      const { unmount } = render(<App />)
      await screen.findByRole('heading', { name: 'Annual Holiday Gala' })

      fireEvent.click(screen.getByRole('link', { name: 'My Events' }))
      expect(path()).toBe('/eventdashboard/my-events')
      expect(screen.getByRole('link', { name: 'My Events' }).getAttribute('aria-current')).toBe(
        'page',
      )
      fireEvent.click(screen.getByRole('link', { name: 'Create Event' }))
      expect(path()).toBe('/eventdashboard/create')
      fireEvent.click(screen.getByRole('link', { name: 'Email Templates' }))
      expect(path()).toBe('/eventdashboard/email-templates')
      unmount()

      // Loaded straight from the address bar.
      fetchMock.mockClear()
      window.history.replaceState({}, '', '/eventdashboard/my-events')
      render(<App />)
      expect(await screen.findByRole('heading', { level: 2, name: 'My Events' })).toBeTruthy()
      expect(fetchMock).toHaveBeenCalledWith('/api/events?page=1&pageSize=12&isSample=false')
      expect(fetchMock.mock.calls.some(([url]) => url.startsWith('/api/events/all'))).toBe(false)
    })

    it('gives an event and each of its tabs a URL, which Back returns through', async () => {
      stubServer(ada, [publicGala])
      window.history.replaceState({}, '', '/eventdashboard')
      render(<App />)
      fireEvent.click(await screen.findByRole('heading', { name: 'Annual Holiday Gala' }))
      expect(path()).toBe(`/eventdashboard/events/${gala.id}`)
      await screen.findByText('Dinner, awards and dancing.')
      expect(screen.getByRole('tab', { name: 'Registrations' }).getAttribute('aria-selected')).toBe(
        'true',
      )

      fireEvent.click(screen.getByRole('tab', { name: 'Attendees' }))
      expect(path()).toBe(`/eventdashboard/events/${gala.id}/attendees`)
      fireEvent.click(screen.getByRole('tab', { name: 'Metrics' }))
      expect(path()).toBe(`/eventdashboard/events/${gala.id}/metrics`)
      expect(screen.getByRole('tab', { name: 'Metrics' }).getAttribute('aria-selected')).toBe(
        'true',
      )

      act(() => window.history.back())
      await waitFor(() =>
        expect(screen.getByRole('tab', { name: 'Attendees' }).getAttribute('aria-selected')).toBe(
          'true',
        ),
      )
      expect(path()).toBe(`/eventdashboard/events/${gala.id}/attendees`)

      fireEvent.click(screen.getByRole('button', { name: 'Edit Event' }))
      expect(path()).toBe(`/eventdashboard/events/${gala.id}/edit`)
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(path()).toBe(`/eventdashboard/events/${gala.id}`)

      fireEvent.click(screen.getByRole('button', { name: 'Back to Events' }))
      expect(path()).toBe('/eventdashboard')
    })

    it('opens an event on the tab in its URL', async () => {
      const fetchMock = stubServer(ada, [publicGala])
      window.history.replaceState({}, '', `/eventdashboard/events/${gala.id}/attendees`)
      render(<App />)
      // Once the server has said who is signed in.
      expect(await screen.findByRole('status', { name: 'Loading the event' })).toBeTruthy()
      await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
      expect(screen.getByRole('tab', { name: 'Attendees' }).getAttribute('aria-selected')).toBe(
        'true',
      )
      expect(fetchMock).toHaveBeenCalledWith(`/api/events/${gala.id}`)
    })

    it('opens the edit form of its URL with the event filled in', async () => {
      stubServer(ada, [publicGala])
      window.history.replaceState({}, '', `/eventdashboard/events/${gala.id}/edit`)
      render(<App />)
      expect(await screen.findByDisplayValue('Annual Holiday Gala')).toBeTruthy()
    })

    it('has no Registrations tab for a private event, not even by URL', async () => {
      stubServer(ada, [gala])
      window.history.replaceState({}, '', `/eventdashboard/events/${gala.id}/registrations`)
      render(<App />)
      await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
      expect(screen.queryByRole('tab', { name: 'Registrations' })).toBeNull()
      expect(screen.getByRole('tab', { name: 'Attendees' }).getAttribute('aria-selected')).toBe(
        'true',
      )
      await waitFor(() => expect(path()).toBe(`/eventdashboard/events/${gala.id}`))
    })

    it('says so for an event of a URL that does not exist', async () => {
      stubServer(ada, [])
      window.history.replaceState({}, '', '/eventdashboard/events/no-such-event')
      render(<App />)
      expect(
        await screen.findByRole('heading', { name: 'This event no longer exists' }),
      ).toBeTruthy()
    })

    it('lists the events the user is going to under Attending', async () => {
      const otherHost = '33333333-3333-4333-8333-333333333333'
      const guestOf: ApiEvent = {
        ...springGala,
        hostId: otherHost,
        isPublic: false,
      }
      const fetchMock = stubServer(ada, [gala], { attending: [guestOf] })
      window.history.replaceState({}, '', '/eventdashboard')
      render(<App />)
      await screen.findByRole('heading', { name: 'Annual Holiday Gala' })

      fireEvent.click(screen.getByRole('link', { name: 'Attending' }))
      expect(path()).toBe('/eventdashboard/attending')
      expect(screen.getByRole('heading', { level: 2, name: 'Attending' })).toBeTruthy()
      expect(await screen.findByRole('heading', { name: 'Spring Gala' })).toBeTruthy()
      expect(fetchMock).toHaveBeenLastCalledWith('/api/events/attending?page=1&pageSize=12')
      // The user's own events are not in it, and there are no status cards.
      expect(screen.queryByRole('heading', { name: 'Annual Holiday Gala' })).toBeNull()
      expect(screen.queryByRole('button', { name: /Total Events/ })).toBeNull()
      // A private event of another host: the user is one of its guests, not its only viewer.
      expect(screen.getByText('Private')).toBeTruthy()

      // Opened from here, its page leads back here.
      fireEvent.click(screen.getByRole('heading', { name: 'Spring Gala' }))
      await screen.findByRole('heading', { level: 1, name: 'Spring Gala' })
      fireEvent.click(screen.getByRole('button', { name: 'Back to Events' }))
      expect(path()).toBe('/eventdashboard/attending')
    })

    it('says how events get under Attending when there are none', async () => {
      stubServer(ada, [gala])
      window.history.replaceState({}, '', '/eventdashboard/attending')
      render(<App />)
      expect(
        await screen.findByRole('heading', { name: "You're not going to any events yet" }),
      ).toBeTruthy()
    })

    it('opens the dashboard for a path under it that is no page', async () => {
      stubServer(ada, [gala])
      window.history.replaceState({}, '', '/eventdashboard/nowhere')
      render(<App />)
      expect(await screen.findByRole('heading', { name: 'All Events' })).toBeTruthy()
      expect(path()).toBe('/eventdashboard')
    })
  })
})
