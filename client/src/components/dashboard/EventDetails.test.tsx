import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/lib/auth'
import {
  ApiError,
  fetchEventRegistrations,
  fetchMyRegistration,
  updateRegistration,
} from '@/lib/events'
import {
  attendOwnEvent,
  fetchEventInvitations,
  fetchMyInvitation,
  inviteGuests,
  removeInvitation,
  resendInvitationEmail,
  setGuestCheckedIn,
  type Invitation,
} from '@/lib/invitations'
import EventDetails from './EventDetails'

vi.mock('@/lib/events', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/events')>()),
  fetchEventRegistrations: vi.fn(async () => []),
  fetchMyRegistration: vi.fn(async () => null),
  updateRegistration: vi.fn(),
}))
vi.mock('@/lib/invitations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/invitations')>()),
  attendOwnEvent: vi.fn(),
  fetchEventInvitations: vi.fn(),
  fetchMyInvitation: vi.fn(),
  inviteGuests: vi.fn(),
  removeInvitation: vi.fn(),
  resendInvitationEmail: vi.fn(),
  setGuestCheckedIn: vi.fn(),
}))

const ada: User = {
  id: '0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  avatarUrl: null,
  createdAt: '2026-11-25T07:08:57.482Z',
}

const event = {
  id: 'ba34b75b-bd29-4ed8-944a-31ec5d690cd8',
  title: 'Annual Holiday Gala',
  description: 'Dinner, awards and dancing.',
  date: 'Dec 05, 2999',
  time: '7:00 PM',
  location: 'Grand Ballroom',
  eventType: 'Social',
  image: '',
  rsvpEnabled: true,
  hostId: ada.id,
}

const grace: Invitation = {
  id: '7a1f6a52-4b53-4b0e-9a3c-0d6c1f2b9e10',
  eventId: event.id,
  email: 'grace@example.com',
  firstName: 'Grace',
  lastName: 'Hopper',
  phone: '+1 555 010 0199',
  status: 'accepted',
  token: 'kq3ZcVbnT0O1p9u4mYx2Hg',
  respondedAt: '2026-11-26T07:08:57.482Z',
  userId: ada.id,
  emailSentAt: '2026-11-25T07:08:58.120Z',
  checkedInAt: null,
  templateId: null,
  createdAt: '2026-11-25T07:08:57.482Z',
  updatedAt: '2026-11-26T07:08:57.482Z',
}
// Invited by email only, and the email did not go out.
const alan: Invitation = {
  ...grace,
  id: 'c0a8012e-0000-4000-8000-000000000002',
  email: 'alan@example.com',
  firstName: null,
  lastName: null,
  phone: null,
  status: 'pending',
  token: 'N-BmF19VFtFEA6IPMJqotw',
  respondedAt: null,
  userId: null,
  emailSentAt: null,
}
// Declined long ago and never emailed, like the guests of the sample events.
const edsger: Invitation = {
  ...alan,
  id: 'c0a8012e-0000-4000-8000-000000000003',
  email: 'edsger@example.com',
  firstName: 'Edsger',
  lastName: 'Dijkstra',
  status: 'declined',
  token: 'aaaaaaaaaaaaaaaaaaaaaa',
}

function renderDetails(props: Partial<React.ComponentProps<typeof EventDetails>> = {}) {
  const view = render(
    <EventDetails
      event={event}
      onEdit={vi.fn()}
      onBack={vi.fn()}
      currentUser={ada}
      isHost
      {...props}
    />,
  )
  // The guest list is on the second of the host's tabs; the page opens on the registrations.
  const attendeesTab = screen.queryByRole('tab', { name: 'Attendees' })
  if (attendeesTab) fireEvent.click(attendeesTab)
  return view
}

/** The card of one guest in the list, found by their email. */
const rowOf = (email: string) =>
  screen
    // The email also starts notices above the list, which are not in a card. A guest without a
    // name has it twice in theirs: as the name and on the line under it.
    .getAllByText((text) => text.startsWith(email))
    .map((element) => element.closest<HTMLElement>('div.rounded-xl'))
    .find((card) => card !== null)!

const writeText = vi.fn(async (_text: string) => {})

beforeEach(() => {
  vi.mocked(fetchEventInvitations).mockReset().mockResolvedValue([grace, alan, edsger])
  vi.mocked(inviteGuests).mockReset()
  vi.mocked(attendOwnEvent).mockReset()
  vi.mocked(removeInvitation).mockReset().mockResolvedValue()
  vi.mocked(resendInvitationEmail).mockReset()
  vi.mocked(setGuestCheckedIn).mockReset()
  writeText.mockClear()
  vi.mocked(fetchEventRegistrations).mockClear()
  vi.mocked(fetchMyRegistration).mockClear()
  vi.mocked(fetchMyInvitation).mockReset().mockResolvedValue(null)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
})

describe('the guest list on the event page', () => {
  it('shows the guests the server has, with their answers', async () => {
    renderDetails()
    expect(screen.getByText('Loading the guest list...')).toBeTruthy()
    expect(await screen.findByText('Grace Hopper')).toBeTruthy()
    expect(fetchEventInvitations).toHaveBeenCalledExactlyOnceWith(event.id)

    expect(screen.getByText('3 Total')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Accepted (1)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Pending (1)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Declined (1)' })).toBeTruthy()

    const row = rowOf('grace@example.com')
    expect(row.textContent).toContain('grace@example.com · +1 555 010 0199')
    expect(within(row).getByText('Has an account')).toBeTruthy()
    expect(within(row).queryByText('Email not sent')).toBeNull()
  })

  it('shows a guest without a name by their email', async () => {
    renderDetails()
    await screen.findByText('Grace Hopper')
    const row = rowOf('alan@example.com')
    // The email is the name and the line under it, and its first letter stands in for initials.
    expect(within(row).getAllByText('alan@example.com')).toHaveLength(2)
    expect(within(row).getByText('A')).toBeTruthy()
    expect(within(row).queryByText('Has an account')).toBeNull()
  })

  it('offers to send the email or copy the link only for a guest who can still answer', async () => {
    renderDetails()
    await screen.findByText('Grace Hopper')
    expect(within(rowOf('alan@example.com')).getByText('Email not sent')).toBeTruthy()
    // Never emailed either, but he has answered.
    expect(within(rowOf('edsger@example.com')).queryByText('Email not sent')).toBeNull()
    expect(screen.getAllByRole('button', { name: /Send the invitation email/ })).toHaveLength(1)
  })

  it('does not load a guest list for someone who is not the host', () => {
    renderDetails({ isHost: false })
    expect(fetchEventInvitations).not.toHaveBeenCalled()
    expect(screen.queryByText('Attendees')).toBeNull()
  })

  it('says so when the guest list cannot be loaded, and tries again', async () => {
    vi.mocked(fetchEventInvitations).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderDetails()
    expect(await screen.findByText('Could not load the guest list')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Grace Hopper')).toBeTruthy()
  })

  it('invites a guest from the dialog and adds them to the list', async () => {
    vi.mocked(fetchEventInvitations).mockResolvedValue([])
    vi.mocked(inviteGuests).mockResolvedValue({ invitations: [grace], alreadyInvited: [] })
    renderDetails()
    expect(await screen.findByText('No guests invited yet')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Invite guest' }))
    const dialog = screen.getByRole('dialog', { name: 'Invite a guest' })
    const type = (label: string | RegExp, value: string) =>
      fireEvent.change(within(dialog).getByLabelText(label), { target: { value } })
    type('First name', 'Grace')
    type('Email', 'Grace@example.com')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send invitation' }))

    expect((await screen.findByRole('status')).textContent).toBe(
      'An invitation was emailed to grace@example.com.',
    )
    // No template picked: the host has none, so there was no picker.
    expect(inviteGuests).toHaveBeenCalledExactlyOnceWith(
      event.id,
      [{ email: 'grace@example.com', firstName: 'Grace', lastName: null, phone: null }],
      null,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Grace Hopper')).toBeTruthy()
    expect(screen.getByText('1 Total')).toBeTruthy()
  })

  it('invites with the email template the host picks in the dialog', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          templates: [
            { id: 'template-friends', name: 'Friends', subject: 'Hi', body: 'Hi' },
            { id: 'template-work', name: 'Work', subject: 'Hello', body: 'Hello' },
          ],
          default: { subject: '', body: '' },
          placeholders: ['name'],
          maxTemplates: 20,
          aiEnabled: false,
        }),
      ),
    )
    vi.mocked(fetchEventInvitations).mockResolvedValue([])
    vi.mocked(inviteGuests).mockResolvedValue({ invitations: [grace], alreadyInvited: [] })
    renderDetails()
    await screen.findByText('No guests invited yet')

    fireEvent.click(screen.getByRole('button', { name: 'Invite guest' }))
    const dialog = screen.getByRole('dialog', { name: 'Invite a guest' })
    const picker = (await within(dialog).findByLabelText('Invitation email')) as HTMLSelectElement
    // The standard email, until the host picks one of theirs.
    expect(picker.value).toBe('')
    fireEvent.change(picker, { target: { value: 'template-work' } })
    fireEvent.change(within(dialog).getByLabelText('Email'), {
      target: { value: 'grace@example.com' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send invitation' }))

    await waitFor(() =>
      expect(inviteGuests).toHaveBeenCalledExactlyOnceWith(
        event.id,
        [{ email: 'grace@example.com', firstName: null, lastName: null, phone: null }],
        'template-work',
      ),
    )
    vi.unstubAllGlobals()
    window.localStorage.clear()
  })

  it('tells the host when the guest is invited but the email did not go out', async () => {
    vi.mocked(fetchEventInvitations).mockResolvedValue([])
    vi.mocked(inviteGuests).mockResolvedValue({ invitations: [alan], alreadyInvited: [] })
    renderDetails()
    await screen.findByText('No guests invited yet')
    fireEvent.click(screen.getByRole('button', { name: 'Invite guest' }))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'alan@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }))

    expect((await screen.findByRole('status')).textContent).toBe(
      'alan@example.com is invited, but the email could not be sent. Send it again or copy their link below.',
    )
    expect(within(rowOf('alan@example.com')).getByText('Email not sent')).toBeTruthy()
  })

  it('keeps the dialog open for a guest who is already invited', async () => {
    vi.mocked(inviteGuests).mockResolvedValue({
      invitations: [],
      alreadyInvited: ['grace@example.com'],
    })
    renderDetails()
    await screen.findByText('Grace Hopper')
    fireEvent.click(screen.getByRole('button', { name: 'Invite guest' }))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'grace@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }))

    const dialog = screen.getByRole('dialog')
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'grace@example.com is already invited to this event.',
    )
    expect(screen.getByText('3 Total')).toBeTruthy()
  })

  it('does not let the host invite themselves', async () => {
    renderDetails()
    await screen.findByText('Grace Hopper')
    fireEvent.click(screen.getByRole('button', { name: 'Invite guest' }))
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: ' Ada@Example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send invitation' }))

    const dialog = screen.getByRole('dialog')
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'That is your own email address. You are hosting this event, so you cannot invite yourself.',
    )
    expect(inviteGuests).not.toHaveBeenCalled()
  })

  it('shows the profile picture of a guest who has one, and their initials otherwise', async () => {
    const picture = 'https://avatars.example.com/grace.png'
    vi.mocked(fetchEventInvitations).mockResolvedValue([
      { ...grace, avatarUrl: picture },
      { ...edsger, avatarUrl: null },
    ])
    const { container } = renderDetails()
    await screen.findByText('Grace Hopper')

    const row = rowOf('grace@example.com')
    expect(row.querySelector('img')!.getAttribute('src')).toBe(picture)
    expect(within(row).queryByText('GH')).toBeNull()
    expect(within(rowOf('edsger@example.com')).getByText('ED')).toBeTruthy()

    // A picture that does not load makes way for the initials.
    fireEvent.error(row.querySelector('img')!)
    expect(within(rowOf('grace@example.com')).getByText('GH')).toBeTruthy()
    expect(container.querySelector(`img[src="${picture}"]`)).toBeNull()
  })

  describe('the host attending their own event', () => {
    const own: Invitation = {
      ...grace,
      id: 'c0a8012e-0000-4000-8000-000000000009',
      email: ada.email,
      firstName: 'Ada',
      lastName: 'Lovelace',
      phone: null,
      emailSentAt: null,
      avatarUrl: null,
    }
    const attendingSwitch = () => screen.getByRole('switch', { name: 'You are attending' })

    it('puts the host on the guest list as going', async () => {
      vi.mocked(attendOwnEvent).mockResolvedValue(own)
      renderDetails()
      // Not until the guest list is there: it says whether the host is on it.
      expect(attendingSwitch()).toHaveProperty('disabled', true)
      await screen.findByText('Grace Hopper')
      expect(attendingSwitch().getAttribute('aria-checked')).toBe('false')

      fireEvent.click(attendingSwitch())
      expect((await screen.findByRole('status')).textContent).toBe(
        'You are on the guest list as going.',
      )
      expect(attendOwnEvent).toHaveBeenCalledExactlyOnceWith(event.id)
      expect(attendingSwitch().getAttribute('aria-checked')).toBe('true')
      expect(rowOf(ada.email).textContent).toContain('Ada Lovelace (you)')
      expect(screen.getByText('4 Total')).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Accepted (2)' })).toBeTruthy()
    })

    it('takes the host off the guest list again', async () => {
      vi.mocked(fetchEventInvitations).mockResolvedValue([grace, own])
      renderDetails()
      await screen.findByText('Grace Hopper')
      expect(attendingSwitch().getAttribute('aria-checked')).toBe('true')

      fireEvent.click(attendingSwitch())
      expect((await screen.findByRole('status')).textContent).toBe('You are off the guest list.')
      expect(removeInvitation).toHaveBeenCalledExactlyOnceWith(event.id, own.id)
      expect(attendOwnEvent).not.toHaveBeenCalled()
      expect(attendingSwitch().getAttribute('aria-checked')).toBe('false')
      expect(screen.getByText('1 Total')).toBeTruthy()
    })

    it('turns an invitation the host once sent themselves into going', async () => {
      // From before hosts were kept from inviting their own address.
      vi.mocked(fetchEventInvitations).mockResolvedValue([{ ...own, status: 'pending' }])
      vi.mocked(attendOwnEvent).mockResolvedValue(own)
      renderDetails()
      await waitFor(() => expect(attendingSwitch()).toHaveProperty('disabled', false))
      expect(attendingSwitch().getAttribute('aria-checked')).toBe('false')

      fireEvent.click(attendingSwitch())
      await waitFor(() => expect(attendingSwitch().getAttribute('aria-checked')).toBe('true'))
      expect(screen.getByText('1 Total')).toBeTruthy()
    })

    it('says why when the event is full', async () => {
      vi.mocked(attendOwnEvent).mockRejectedValue(new ApiError(409, ['This event is full']))
      renderDetails()
      await screen.findByText('Grace Hopper')
      fireEvent.click(attendingSwitch())
      expect((await screen.findByRole('alert')).textContent).toBe('This event is full')
      expect(attendingSwitch().getAttribute('aria-checked')).toBe('false')
      expect(screen.getByText('3 Total')).toBeTruthy()
    })
  })

  it('sends the email again and takes the notice off the guest', async () => {
    vi.mocked(resendInvitationEmail).mockResolvedValue({
      ...alan,
      emailSentAt: '2026-11-27T10:00:00.000Z',
    })
    renderDetails()
    await screen.findByText('Grace Hopper')
    fireEvent.click(
      screen.getByRole('button', { name: 'Send the invitation email to alan@example.com' }),
    )

    expect((await screen.findByRole('status')).textContent).toBe(
      'An invitation was emailed to alan@example.com.',
    )
    expect(resendInvitationEmail).toHaveBeenCalledExactlyOnceWith(event.id, alan.id)
    expect(screen.queryByText('Email not sent')).toBeNull()
  })

  it('shows why the email could not be sent', async () => {
    vi.mocked(resendInvitationEmail).mockRejectedValue(
      new ApiError(502, ['The email could not be sent. Try again later']),
    )
    renderDetails()
    await screen.findByText('Grace Hopper')
    fireEvent.click(
      screen.getByRole('button', { name: 'Send the invitation email to alan@example.com' }),
    )
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The email could not be sent. Try again later',
    )
    expect(screen.getByText('Email not sent')).toBeTruthy()
  })

  it('copies the link of a guest for the host to pass on', async () => {
    renderDetails()
    await screen.findByText('Grace Hopper')
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy the invitation link of alan@example.com' }),
    )
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledExactlyOnceWith(
        `${window.location.origin}/rsvp/N-BmF19VFtFEA6IPMJqotw`,
      ),
    )
    expect((await screen.findByRole('status')).textContent).toContain(
      'The link for alan@example.com was copied.',
    )
  })

  it('shows the link when the browser will not copy it', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'))
    renderDetails()
    await screen.findByText('Grace Hopper')
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy the invitation link of alan@example.com' }),
    )
    expect((await screen.findByRole('status')).textContent).toBe(
      `The link for alan@example.com: ${window.location.origin}/rsvp/N-BmF19VFtFEA6IPMJqotw`,
    )
  })

  /** Presses Remove on a guest's card, which asks before it removes. */
  const askToRemove = (email: string) => {
    fireEvent.click(screen.getByRole('button', { name: `Remove ${email}` }))
    return screen.getByRole('dialog', { name: 'Remove this guest?' })
  }

  it('asks before it uninvites a guest, and says who', async () => {
    renderDetails()
    await screen.findByText('Grace Hopper')
    const dialog = askToRemove('grace@example.com')
    expect(dialog.textContent).toContain('Grace Hopper (grace@example.com)')
    // Nothing happens until the host says so.
    expect(removeInvitation).not.toHaveBeenCalled()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove guest' }))
    await waitFor(() => expect(screen.queryByText('Grace Hopper')).toBeNull())
    expect(removeInvitation).toHaveBeenCalledExactlyOnceWith(event.id, grace.id)
    expect(screen.queryByRole('dialog', { name: 'Remove this guest?' })).toBeNull()
    expect(screen.getByText('2 Total')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('grace@example.com is no longer invited.')
  })

  it('keeps a guest the host decides not to remove after all', async () => {
    renderDetails()
    await screen.findByText('Grace Hopper')
    const dialog = askToRemove('grace@example.com')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep guest' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Remove this guest?' })).toBeNull(),
    )
    expect(removeInvitation).not.toHaveBeenCalled()
    expect(screen.getByText('Grace Hopper')).toBeTruthy()
    expect(screen.getByText('3 Total')).toBeTruthy()
  })

  it('names a guest without a name by their email when it asks', async () => {
    renderDetails()
    await screen.findByText('Grace Hopper')
    expect(askToRemove('alan@example.com').textContent).toContain('alan@example.com will')
  })

  it('keeps the guest when they cannot be removed', async () => {
    vi.mocked(removeInvitation).mockRejectedValue(new TypeError('Failed to fetch'))
    renderDetails()
    await screen.findByText('Grace Hopper')
    fireEvent.click(
      within(askToRemove('grace@example.com')).getByRole('button', { name: 'Remove guest' }),
    )
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not remove the guest. Check your connection and try again.',
    )
    expect(screen.getByText('Grace Hopper')).toBeTruthy()
  })

  describe('checking guests in', () => {
    const checkedIn: Invitation = { ...grace, checkedInAt: '2999-12-05T19:02:00.000Z' }

    it('checks in a guest who accepted, on the server, and counts them', async () => {
      vi.mocked(setGuestCheckedIn).mockResolvedValue(checkedIn)
      renderDetails()
      await screen.findByText('Grace Hopper')
      expect(screen.getByText('0 of 1 attendees')).toBeTruthy()
      // Only Grace accepted, so only she can be checked in.
      fireEvent.click(screen.getByRole('button', { name: 'Check In' }))

      expect(await screen.findByRole('button', { name: 'Checked In' })).toBeTruthy()
      expect(setGuestCheckedIn).toHaveBeenCalledExactlyOnceWith(event.id, grace.id, true)
      expect(screen.getByText('1 of 1 attendees')).toBeTruthy()
      expect(screen.getByText('100%')).toBeTruthy()
    })

    it('shows the check-ins the server has, so that a reload does not lose them', async () => {
      vi.mocked(fetchEventInvitations).mockResolvedValue([checkedIn, alan, edsger])
      renderDetails()
      expect(await screen.findByRole('button', { name: 'Checked In' })).toBeTruthy()
      expect(screen.getByText('1 of 1 attendees')).toBeTruthy()
    })

    it('checks a guest out again', async () => {
      vi.mocked(fetchEventInvitations).mockResolvedValue([checkedIn, alan, edsger])
      vi.mocked(setGuestCheckedIn).mockResolvedValue(grace)
      renderDetails()
      fireEvent.click(await screen.findByRole('button', { name: 'Checked In' }))

      expect(await screen.findByRole('button', { name: 'Check In' })).toBeTruthy()
      expect(setGuestCheckedIn).toHaveBeenCalledExactlyOnceWith(event.id, grace.id, false)
      expect(screen.getByText('0 of 1 attendees')).toBeTruthy()
    })

    it('says why when the server refuses, and leaves the guest as they were', async () => {
      vi.mocked(setGuestCheckedIn).mockRejectedValue(
        new ApiError(409, ['Only a guest who accepted can be checked in']),
      )
      renderDetails()
      await screen.findByText('Grace Hopper')
      fireEvent.click(screen.getByRole('button', { name: 'Check In' }))

      expect((await screen.findByRole('alert')).textContent).toBe(
        'Only a guest who accepted can be checked in',
      )
      expect(screen.getByRole('button', { name: 'Check In' })).toBeTruthy()
      expect(screen.getByText('0 of 1 attendees')).toBeTruthy()
    })
  })

  describe('of an event that has ended', () => {
    const over = { ...event, status: 'Past' }

    it('takes no new guests', async () => {
      renderDetails({ event: over })
      await screen.findByText('Grace Hopper')
      expect(screen.getByRole('button', { name: 'Invite guest' })).toHaveProperty('disabled', true)
      expect(
        screen.getByText(
          'This event has ended: guests can no longer be invited, and the ones on the list can no longer answer.',
        ),
      ).toBeTruthy()
    })

    it('does not offer to email a guest who never got their invitation', async () => {
      renderDetails({ event: over })
      await screen.findByText('Grace Hopper')
      expect(screen.queryByText('Email not sent')).toBeNull()
      expect(screen.queryByRole('button', { name: /Send the invitation email/ })).toBeNull()
    })

    it('still lets the host check guests in and take them off the list', async () => {
      renderDetails({ event: over })
      await screen.findByText('Grace Hopper')
      expect(screen.getByRole('button', { name: 'Check In' })).toHaveProperty('disabled', false)
      expect(screen.getByRole('button', { name: 'Remove grace@example.com' })).toHaveProperty(
        'disabled',
        false,
      )
    })
  })

  it('shows when the event ends next to when it starts', () => {
    renderDetails({
      event: {
        ...event,
        startsAt: new Date(2999, 11, 5, 19, 0).toISOString(),
        endsAt: new Date(2999, 11, 5, 23, 30).toISOString(),
      },
    })
    expect(screen.getByText('7:00 PM – 11:30 PM')).toBeTruthy()
  })
})

describe('registration requests', () => {
  const graceRequest = {
    id: '5b0c9a8e-0000-4000-8000-000000000010',
    eventId: event.id,
    userId: '22222222-2222-4222-8222-222222222222',
    firstName: 'Grace',
    lastName: 'Hopper',
    email: 'grace@example.com',
    referralSource: 'Unknown' as const,
    referralOther: null,
    status: 'open' as const,
    createdAt: '2026-11-25T07:08:57.482Z',
  }
  const visitor: User = { ...ada, id: graceRequest.userId, email: graceRequest.email }

  const renderAs = (props: Partial<React.ComponentProps<typeof EventDetails>>) =>
    render(
      <EventDetails
        event={{ ...event, isPublic: true, status: 'Upcoming' }}
        onEdit={vi.fn()}
        onBack={vi.fn()}
        currentUser={visitor}
        isHost={false}
        {...props}
      />,
    )

  it('lets a visitor register for a public upcoming event', async () => {
    renderAs({})
    expect(await screen.findByRole('button', { name: 'Register for Event' })).toBeTruthy()
  })

  it('shows no registration at all on a private event, which is by invitation only', async () => {
    renderAs({ event: { ...event, isPublic: false, status: 'Upcoming' } })
    expect(screen.getByRole('heading', { level: 1, name: event.title })).toBeTruthy()
    expect(screen.queryByText('Event Registration')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Register for Event' })).toBeNull()
    expect(screen.queryByText('Registration is closed')).toBeNull()
    // Not even asked for.
    await waitFor(() => expect(fetchMyRegistration).not.toHaveBeenCalled())
  })

  it('gives the host of a private event no Registrations tab', async () => {
    renderAs({ event: { ...event, isPublic: false }, currentUser: ada, isHost: true })
    expect(screen.queryByRole('tab', { name: 'Registrations' })).toBeNull()
    // The guest list is the first tab instead.
    expect(screen.getByRole('tab', { name: 'Attendees' }).getAttribute('aria-selected')).toBe(
      'true',
    )
    expect(await screen.findByText('Grace Hopper')).toBeTruthy()
    expect(fetchEventRegistrations).not.toHaveBeenCalled()
  })

  it('shows the tab it is given, and asks for another instead of switching', () => {
    const onTabChange = vi.fn()
    renderAs({ currentUser: ada, isHost: true, tab: 'metrics', onTabChange })
    expect(screen.getByRole('tab', { name: 'Metrics' }).getAttribute('aria-selected')).toBe('true')

    fireEvent.click(screen.getByRole('tab', { name: 'Attendees' }))
    expect(onTabChange).toHaveBeenCalledExactlyOnceWith('attendees')
    expect(screen.getByRole('tab', { name: 'Metrics' }).getAttribute('aria-selected')).toBe('true')
  })

  it('shows the first tab for one a private event does not have', () => {
    renderAs({
      event: { ...event, isPublic: false },
      currentUser: ada,
      isHost: true,
      tab: 'registrations',
      onTabChange: vi.fn(),
    })
    expect(screen.getByRole('tab', { name: 'Attendees' }).getAttribute('aria-selected')).toBe(
      'true',
    )
  })

  describe('of a public event with Guest Registration switched off', () => {
    const closed = { ...event, isPublic: true, status: 'Upcoming', rsvpEnabled: false }

    it('still shows the host the requests made before, with why no new ones come in', async () => {
      vi.mocked(fetchEventRegistrations).mockResolvedValueOnce([graceRequest])
      renderAs({ event: closed, currentUser: ada, isHost: true })

      // The tab the page opens on is not empty.
      expect(screen.getByRole('tab', { name: 'Registrations' }).getAttribute('aria-selected')).toBe(
        'true',
      )
      expect(await screen.findByText('grace@example.com')).toBeTruthy()
      expect(screen.getByText(/Guest Registration is switched off for this event/)).toBeTruthy()
      expect(screen.getByText('1 Registration')).toBeTruthy()
      // And they can still be reviewed.
      expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Decline' })).toBeTruthy()
    })

    it('tells the host so when there are no requests either', async () => {
      renderAs({ event: closed, currentUser: ada, isHost: true })
      expect(await screen.findByText('No registrations yet')).toBeTruthy()
      expect(screen.getByText(/Guest Registration is switched off for this event/)).toBeTruthy()
    })

    it('tells a visitor that registration is closed, instead of showing nothing', async () => {
      renderAs({ event: closed })
      expect(await screen.findByText('Registration is closed')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Register for Event' })).toBeNull()
    })

    it('still shows a visitor what became of the request they made before', async () => {
      vi.mocked(fetchMyRegistration).mockResolvedValueOnce({ ...graceRequest, status: 'accepted' })
      renderAs({ event: closed })
      expect(await screen.findByText('Registration: accepted')).toBeTruthy()
    })
  })

  it('tells a visitor that a past event has ended', async () => {
    renderAs({ event: { ...event, isPublic: true, status: 'Past' } })
    expect(await screen.findByText('This event has ended')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Register for Event' })).toBeNull()
  })

  it('shows an invited guest their invitation instead of registering', async () => {
    vi.mocked(fetchMyInvitation).mockResolvedValue({ ...alan, email: visitor.email })
    renderAs({})
    expect(await screen.findByText("You're invited")).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Your Invitation' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Respond to invitation' }).getAttribute('href')).toBe(
      `${window.location.origin}/rsvp/${alan.token}`,
    )
    expect(screen.queryByRole('button', { name: 'Register for Event' })).toBeNull()
    expect(screen.queryByText('Event Registration')).toBeNull()
    expect(fetchMyInvitation).toHaveBeenCalledExactlyOnceWith(event.id)
  })

  it('shows a guest of a private event that they are going, and lets them change it', async () => {
    vi.mocked(fetchMyInvitation).mockResolvedValue({ ...grace, email: visitor.email })
    renderAs({ event: { ...event, isPublic: false, status: 'Upcoming' } })
    expect(await screen.findByText("You're going")).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Change your answer' })).toBeTruthy()
  })

  it('offers no way to answer once the event is over', async () => {
    vi.mocked(fetchMyInvitation).mockResolvedValue({ ...edsger, email: visitor.email })
    renderAs({ event: { ...event, isPublic: true, status: 'Past' } })
    expect(await screen.findByText('You declined')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Change your answer' })).toBeNull()
  })

  it('does not offer to register before it knows whether the visitor is invited', async () => {
    vi.mocked(fetchMyInvitation).mockReturnValue(new Promise(() => {}))
    renderAs({})
    await waitFor(() => expect(fetchMyRegistration).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Checking registration...' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Register for Event' })).toBeNull()
  })

  it('does not ask the host for their own invitation', () => {
    renderAs({ currentUser: ada, isHost: true })
    expect(fetchMyInvitation).not.toHaveBeenCalled()
  })

  it('reloads the guest list when the host accepts a request', async () => {
    vi.mocked(fetchEventRegistrations).mockResolvedValueOnce([graceRequest])
    vi.mocked(updateRegistration).mockResolvedValueOnce({ ...graceRequest, status: 'accepted' })
    renderAs({ currentUser: ada, isHost: true })

    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    await waitFor(() => expect(fetchEventInvitations).toHaveBeenCalledTimes(2))
    expect(updateRegistration).toHaveBeenCalledExactlyOnceWith(
      event.id,
      graceRequest.id,
      'accepted',
    )
    expect(await screen.findByText('accepted')).toBeTruthy()
  })

  it('shows why the host could not accept, and keeps the request open', async () => {
    vi.mocked(fetchEventRegistrations).mockResolvedValueOnce([graceRequest])
    vi.mocked(updateRegistration).mockRejectedValueOnce(new ApiError(409, ['This event is full']))
    renderAs({ currentUser: ada, isHost: true })

    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    expect(await screen.findByText('This event is full')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Accept' })).toBeTruthy()
    expect(fetchEventInvitations).toHaveBeenCalledTimes(1)
  })
})
