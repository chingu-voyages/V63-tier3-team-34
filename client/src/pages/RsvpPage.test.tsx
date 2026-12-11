import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '@/App'
import type { User } from '@/lib/auth'
import type { ApiEvent } from '@/lib/events'
import type { Invitation } from '@/lib/invitations'

const ada: User = {
  id: '0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  avatarUrl: null,
  createdAt: '2026-11-25T07:08:57.482Z',
}

const gala: ApiEvent = {
  id: 'ba34b75b-bd29-4ed8-944a-31ec5d690cd8',
  shareToken: 'N-BmF19VFtFEA6IPMJqotw',
  hostId: '11111111-1111-4111-8111-111111111111',
  title: 'Annual Holiday Gala',
  description: 'Dinner, awards and dancing.',
  location: 'Grand Ballroom',
  // Built from local-time parts, so the date on screen is the same in any timezone.
  startsAt: new Date(2999, 11, 5, 19, 0).toISOString(),
  endsAt: null,
  eventType: 'Social',
  imageUrl: null,
  maxGuests: 30,
  admissionPrice: 50,
  isPublic: false,
  rsvpEnabled: true,
  isSample: false,
  createdAt: '2026-11-20T07:08:57.482Z',
  updatedAt: '2026-11-20T07:08:57.482Z',
}

const token = 'kq3ZcVbnT0O1p9u4mYx2Hg'

const pending: Invitation = {
  id: '7a1f6a52-4b53-4b0e-9a3c-0d6c1f2b9e10',
  eventId: gala.id,
  email: 'grace@example.com',
  firstName: 'Grace',
  lastName: null,
  phone: null,
  status: 'pending',
  token,
  respondedAt: null,
  userId: null,
  emailSentAt: '2026-11-25T07:08:58.120Z',
  createdAt: '2026-11-25T07:08:57.482Z',
  updatedAt: '2026-11-25T07:08:58.120Z',
}

interface Server {
  user?: User | null
  invitation?: Invitation | null
  event?: ApiEvent
  /** Answers a guest's answer with this error instead of saving it. */
  refuse?: { status: number; error: string }
}

/**
 * Stands in for the server: one invitation behind `token`, which a PATCH changes the way the
 * real server does, attaching the signed-in user included.
 */
function stubServer({ user = null, invitation = pending, event = gala, refuse }: Server = {}) {
  // `unreachable`: how many of the next requests for the invitation do not get through.
  const state = { user, invitation, unreachable: 0 }
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/me') return Response.json({ user: state.user })
    if (url === '/api/auth/logout') {
      state.user = null
      return new Response(null, { status: 204 })
    }
    if (url === `/api/invitations/${token}`) {
      if (state.unreachable > 0) {
        state.unreachable -= 1
        throw new TypeError('Failed to fetch')
      }
      if (!state.invitation) {
        return Response.json({ error: 'Invitation not found' }, { status: 404 })
      }
      if (init?.method === 'PATCH') {
        if (refuse) return Response.json({ error: refuse.error }, { status: refuse.status })
        const answer = JSON.parse(init.body as string) as Partial<Invitation>
        state.invitation = {
          ...state.invitation,
          status: answer.status!,
          firstName: answer.firstName || null,
          lastName: answer.lastName || null,
          phone: answer.phone || null,
          respondedAt: '2026-11-26T07:08:57.482Z',
          userId: state.invitation.userId ?? state.user?.id ?? null,
        }
      }
      return Response.json({ invitation: state.invitation, event })
    }
    return Response.json({ error: 'Invitation not found' }, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, state }
}

function open(path = `/rsvp/${token}`) {
  window.history.replaceState({}, '', path)
  return render(<App />)
}

const value = (label: string | RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value
const type = (label: string | RegExp, text: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: text } })
const answers = (fetchMock: ReturnType<typeof stubServer>['fetchMock']) =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'PATCH')
    .map(([, init]) => JSON.parse(init!.body as string) as unknown)

beforeEach(() => {
  window.history.replaceState({}, '', '/')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the page behind a guest link', () => {
  it('shows the event and what the host knows about the guest, without a login', async () => {
    const { fetchMock } = stubServer()
    open()
    expect(screen.getByRole('status', { name: 'Loading your invitation' })).toBeTruthy()

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' }),
    ).toBeTruthy()
    expect(screen.getByText('Thursday, December 5, 2999')).toBeTruthy()
    expect(screen.getByText('7:00 PM')).toBeTruthy()
    expect(screen.getByText('Grand Ballroom')).toBeTruthy()
    expect(screen.getByText('Dinner, awards and dancing.')).toBeTruthy()
    expect(screen.getByText('grace@example.com')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Will you be there?' })).toBeTruthy()
    expect(value('First name')).toBe('Grace')
    expect(value('Last name')).toBe('')
    expect(value(/Phone number/)).toBe('')
    // It stands on its own: the site's navigation is not for a guest.
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual([
      '/api/auth/me',
      `/api/invitations/${token}`,
    ])
  })

  it('accepts with the name and phone number the guest fills in', async () => {
    const { fetchMock } = stubServer()
    open()
    await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
    type('Last name', 'Hopper')
    type(/Phone number/, '+1 555 010 0199')
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))

    // The form makes way for the answer, which is where the keyboard is taken.
    const heading = await screen.findByRole('heading', { name: 'You are going' })
    expect(document.activeElement).toBe(heading)
    expect(screen.getByRole('status').textContent).toBe(
      'The host has your answer and is expecting you.',
    )
    expect(answers(fetchMock)).toEqual([
      { status: 'accepted', firstName: 'Grace', lastName: 'Hopper', phone: '+1 555 010 0199' },
    ])
    const answer = within(screen.getByRole('region', { name: 'You are going' }))
    expect(answer.getByText('Grace Hopper')).toBeTruthy()
    expect(answer.getByText('+1 555 010 0199')).toBeTruthy()
    expect(answer.getByText('grace@example.com')).toBeTruthy()
    expect(screen.queryByLabelText('First name')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
  })

  it('declines, and lets the guest change their mind', async () => {
    const { fetchMock } = stubServer()
    open()
    await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }))
    expect(await screen.findByRole('heading', { name: 'You declined' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe(
      'The host has your answer and knows you cannot come.',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Change my answer' }))
    expect(screen.getByRole('heading', { name: 'Change your answer' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('First name'))
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))

    expect(await screen.findByRole('heading', { name: 'You are going' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'You declined' })).toBeNull()
    expect(answers(fetchMock)).toMatchObject([{ status: 'declined' }, { status: 'accepted' }])
  })

  it('shows the answer a guest gave before', async () => {
    stubServer({ invitation: { ...pending, status: 'accepted', phone: '555 0100' } })
    open()
    const heading = await screen.findByRole('heading', { name: 'You are going' })
    // Nothing was swapped on the way here, so the page does not start in the middle.
    expect(document.activeElement).not.toBe(heading)
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Change my answer' }))
    expect(value(/Phone number/)).toBe('555 0100')
  })

  it('keeps the answer when the guest thinks better of changing it', async () => {
    const { fetchMock } = stubServer({
      invitation: { ...pending, status: 'accepted', lastName: 'Hopper' },
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }))
    type('Last name', 'Murray')
    fireEvent.click(screen.getByRole('button', { name: 'Keep my answer' }))

    const heading = screen.getByRole('heading', { name: 'You are going' })
    expect(document.activeElement).toBe(heading)
    expect(screen.getByText('Grace Hopper')).toBeTruthy()
    expect(answers(fetchMock)).toEqual([])
    // What was typed over the answer is gone the next time round.
    fireEvent.click(screen.getByRole('button', { name: 'Change my answer' }))
    expect(value('Last name')).toBe('Hopper')
  })

  it('stays on the form when a changed answer is refused', async () => {
    stubServer({
      invitation: { ...pending, status: 'declined' },
      refuse: { status: 409, error: 'This event is full' },
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Change my answer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect((await screen.findByRole('alert')).textContent).toBe('This event is full')
    expect(screen.getByRole('heading', { name: 'Change your answer' })).toBeTruthy()

    // Giving up on the change leaves the answer as it was, without the error.
    fireEvent.click(screen.getByRole('button', { name: 'Keep my answer' }))
    expect(screen.getByRole('heading', { name: 'You declined' })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('offers a guest who is not signed in to sign in, and to come back to this page', async () => {
    stubServer()
    open()
    await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
    expect(screen.getByText('Have an account?')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Continue with GitHub' }).getAttribute('href')).toBe(
      `/api/auth/github?returnTo=${encodeURIComponent(`/rsvp/${token}`)}`,
    )
    expect(screen.getByRole('link', { name: 'Continue with Google' }).getAttribute('href')).toBe(
      `/api/auth/google?returnTo=${encodeURIComponent(`/rsvp/${token}`)}`,
    )
    expect(screen.queryByRole('button', { name: 'Add to my account' })).toBeNull()
  })

  it('says whose account the answer goes to, and keeps it there', async () => {
    stubServer({ user: ada, invitation: { ...pending, firstName: null } })
    open()
    await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
    // The host gave no name, so the form starts with the one of the account.
    expect(value('First name')).toBe('Ada')
    expect(value('Last name')).toBe('Lovelace')
    expect(screen.getByText(/Your answer will be kept in this account\./).textContent).toContain(
      'Answering as Ada Lovelace (ada@example.com).',
    )
    expect(screen.queryByRole('link', { name: 'Continue with GitHub' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect(await screen.findByText(/This invitation is kept in your account\./)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add to my account' })).toBeNull()
  })

  it('keeps the name the host entered over the one of the account', async () => {
    stubServer({ user: ada })
    open()
    await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
    expect(value('First name')).toBe('Grace')
    expect(value('Last name')).toBe('Lovelace')
  })

  it('adds an invitation that was answered before signing in to the account', async () => {
    const { fetchMock } = stubServer({
      user: ada,
      invitation: { ...pending, status: 'declined', lastName: 'Hopper' },
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Add to my account' }))

    expect(await screen.findByText(/This invitation is kept in your account\./)).toBeTruthy()
    // The same answer again: only who gave it is new.
    expect(answers(fetchMock)).toEqual([
      { status: 'declined', firstName: 'Grace', lastName: 'Hopper', phone: '' },
    ])
    expect(screen.queryByRole('button', { name: 'Add to my account' })).toBeNull()
  })

  it('says why next to the answer when it cannot be added to the account', async () => {
    const { state } = stubServer({ user: ada, invitation: { ...pending, status: 'accepted' } })
    open()
    const add = await screen.findByRole('button', { name: 'Add to my account' })
    state.unreachable = 1
    fireEvent.click(add)
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not save your answer. Check your connection and try again.',
    )
    expect(screen.getByRole('heading', { name: 'You are going' })).toBeTruthy()
  })

  it('says so when the invitation is in the account of someone else', async () => {
    stubServer({
      user: ada,
      invitation: {
        ...pending,
        status: 'accepted',
        userId: '22222222-2222-4222-8222-222222222222',
      },
    })
    open()
    expect(await screen.findByText(/This invitation is kept in another account\./)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add to my account' })).toBeNull()
  })

  it('lets someone who is signed in as the wrong person log out first', async () => {
    const { fetchMock } = stubServer({ user: ada })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Not you? Log out' }))
    expect(await screen.findByText('Have an account?')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' })
    // What was typed stays, and nothing was answered.
    expect(value('First name')).toBe('Grace')
    expect(answers(fetchMock)).toEqual([])
  })

  it.each([
    ['the event is full', { status: 409, error: 'This event is full' }],
    ['the phone number is refused', { status: 400, error: 'phone must be a phone number' }],
  ])('shows why when %s', async (_name, refuse) => {
    stubServer({ refuse })
    open()
    await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect((await screen.findByRole('alert')).textContent).toBe(refuse.error)
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Will you be there?' })).toBeTruthy()
  })

  it('says so when the answer cannot be sent', async () => {
    const { state } = stubServer()
    open()
    await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
    state.unreachable = 1
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not save your answer. Check your connection and try again.',
    )
  })

  it('does not take answers for an event that has them switched off', async () => {
    stubServer({ event: { ...gala, rsvpEnabled: false } })
    open()
    await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
    expect(
      screen.getByText('The host is not taking answers for this event at the moment.'),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Accept' })).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: 'Decline' })).toHaveProperty('disabled', true)
  })

  it('shows an answer that can no longer be changed', async () => {
    stubServer({
      invitation: { ...pending, status: 'accepted' },
      event: { ...gala, rsvpEnabled: false },
    })
    open()
    expect(await screen.findByRole('heading', { name: 'You are going' })).toBeTruthy()
    expect(
      screen.getByText('The host is not taking changes for this event at the moment.'),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Change my answer' })).toBeNull()
  })

  it('says so when the link does not work', async () => {
    stubServer({ invitation: null })
    open()
    const heading = await screen.findByRole('heading', {
      name: 'This invitation link does not work',
    })
    expect(
      within(heading.parentElement!.parentElement!).getByRole('link', { name: 'Back to home' }),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull()
  })

  it('says so when the invitation is withdrawn while the page is open', async () => {
    const { state } = stubServer()
    open()
    await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' })
    state.invitation = null
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }))
    expect(
      await screen.findByRole('heading', { name: 'This invitation link does not work' }),
    ).toBeTruthy()
  })

  it('offers to try again when the invitation cannot be loaded', async () => {
    const { state } = stubServer()
    state.unreachable = 1
    open()
    expect(
      await screen.findByRole('heading', { name: 'Could not load your invitation' }),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Annual Holiday Gala' }),
    ).toBeTruthy()
  })
})
