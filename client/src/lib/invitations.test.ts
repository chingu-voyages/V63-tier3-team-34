import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type ApiEvent } from './events'
import {
  answerInvitation,
  attendOwnEvent,
  fetchEventInvitations,
  fetchInvitation,
  invitationLink,
  inviteGuests,
  removeInvitation,
  resendInvitationEmail,
  setGuestCheckedIn,
  type Invitation,
} from './invitations'

const eventId = 'ba34b75b-bd29-4ed8-944a-31ec5d690cd8'

const invitation: Invitation = {
  id: '7a1f6a52-4b53-4b0e-9a3c-0d6c1f2b9e10',
  eventId,
  email: 'grace@example.com',
  firstName: 'Grace',
  lastName: 'Hopper',
  phone: null,
  status: 'pending',
  token: 'kq3ZcVbnT0O1p9u4mYx2Hg',
  respondedAt: null,
  userId: null,
  emailSentAt: '2026-11-25T07:08:58.120Z',
  checkedInAt: null,
  templateId: null,
  createdAt: '2026-11-25T07:08:57.482Z',
  updatedAt: '2026-11-25T07:08:58.120Z',
}

const event = { id: eventId, title: 'Team Kickoff' } as ApiEvent

const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const json = { method: expect.any(String), headers: { 'Content-Type': 'application/json' } }

const stub = (response: () => Response) => {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => response())
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}
const bodyOf = (init: RequestInit | undefined) => JSON.parse(init!.body as string) as unknown

afterEach(() => vi.unstubAllGlobals())

describe('inviteGuests', () => {
  it('posts the guests with the time zone of the browser and returns what the server did', async () => {
    const result = { invitations: [invitation], alreadyInvited: ['alan@example.com'] }
    const fetchMock = stub(() => Response.json(result, { status: 201 }))
    const guests = [{ email: 'grace@example.com', firstName: 'Grace', phone: '555 0100' }]

    expect(await inviteGuests(eventId, guests)).toEqual(result)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(`/api/events/${eventId}/invitations`)
    expect(init).toMatchObject({ ...json, method: 'POST' })
    expect(bodyOf(init)).toEqual({ guests, timeZone })
  })

  it('sends the email template the host picked, and none for the standard email', async () => {
    const fetchMock = stub(() => Response.json({ invitations: [], alreadyInvited: [] }))
    const guests = [{ email: 'grace@example.com' }]

    await inviteGuests(eventId, guests, 'template-work')
    expect(bodyOf(fetchMock.mock.calls[0]![1])).toEqual({
      guests,
      timeZone,
      templateId: 'template-work',
    })
    await inviteGuests(eventId, guests, null)
    expect(bodyOf(fetchMock.mock.calls[1]![1])).toEqual({ guests, timeZone })
  })

  it('rejects with the messages of the server when a guest is refused', async () => {
    stub(() =>
      Response.json(
        { error: 'Validation failed', details: ['guests: "nope" is not a valid email address'] },
        { status: 400 },
      ),
    )
    const error = await inviteGuests(eventId, [{ email: 'nope' }]).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).messages).toEqual(['guests: "nope" is not a valid email address'])
  })
})

describe('fetchEventInvitations', () => {
  it('returns the guest list of the event', async () => {
    const fetchMock = stub(() => Response.json({ invitations: [invitation] }))
    expect(await fetchEventInvitations(eventId)).toEqual([invitation])
    expect(fetchMock.mock.calls[0]![0]).toBe(`/api/events/${eventId}/invitations`)
  })

  it('rejects when the server refuses', async () => {
    stub(() => Response.json({ error: 'Only the host of this event can do that' }, { status: 403 }))
    await expect(fetchEventInvitations(eventId)).rejects.toThrow(
      'Only the host of this event can do that',
    )
  })
})

describe('removeInvitation', () => {
  it('deletes the invitation', async () => {
    const fetchMock = stub(() => new Response(null, { status: 204 }))
    await removeInvitation(eventId, invitation.id)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      `/api/events/${eventId}/invitations/${invitation.id}`,
      { method: 'DELETE' },
    )
  })

  it('takes an invitation that is already gone as removed', async () => {
    stub(() => Response.json({ error: 'Invitation not found' }, { status: 404 }))
    await expect(removeInvitation(eventId, invitation.id)).resolves.toBeUndefined()
  })

  it('rejects on any other error', async () => {
    stub(() => Response.json({ error: 'Internal server error' }, { status: 500 }))
    await expect(removeInvitation(eventId, invitation.id)).rejects.toThrow('Internal server error')
  })
})

describe('attendOwnEvent', () => {
  it('puts the host on the guest list and returns their invitation', async () => {
    const own = { ...invitation, status: 'accepted' as const, avatarUrl: null }
    const fetchMock = stub(() => Response.json({ invitation: own }))
    expect(await attendOwnEvent(eventId)).toEqual(own)
    expect(fetchMock.mock.calls[0]).toEqual([
      `/api/events/${eventId}/invitations/me`,
      { method: 'PUT' },
    ])
  })

  it('rejects with the reason when the event is full', async () => {
    stub(() => Response.json({ error: 'This event is full' }, { status: 409 }))
    await expect(attendOwnEvent(eventId)).rejects.toThrow('This event is full')
  })
})

describe('setGuestCheckedIn', () => {
  it('checks the guest in, or out, and returns the invitation as the server keeps it', async () => {
    const checkedIn = { ...invitation, checkedInAt: '2026-12-05T19:02:00.000Z' }
    const fetchMock = stub(() => Response.json({ invitation: checkedIn }))
    expect(await setGuestCheckedIn(eventId, invitation.id, true)).toEqual(checkedIn)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(`/api/events/${eventId}/invitations/${invitation.id}`)
    expect(init).toMatchObject({ ...json, method: 'PATCH' })
    expect(bodyOf(init)).toEqual({ checkedIn: true })

    await setGuestCheckedIn(eventId, invitation.id, false)
    expect(bodyOf(fetchMock.mock.calls[1]![1])).toEqual({ checkedIn: false })
  })

  it('rejects with the reason for a guest who has not accepted', async () => {
    stub(() =>
      Response.json({ error: 'Only a guest who accepted can be checked in' }, { status: 409 }),
    )
    await expect(setGuestCheckedIn(eventId, invitation.id, true)).rejects.toThrow(
      'Only a guest who accepted can be checked in',
    )
  })
})

describe('resendInvitationEmail', () => {
  it('asks for the email again and returns the invitation', async () => {
    const fetchMock = stub(() => Response.json(invitation))
    expect(await resendInvitationEmail(eventId, invitation.id)).toEqual(invitation)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(`/api/events/${eventId}/invitations/${invitation.id}/send`)
    expect(init).toMatchObject({ ...json, method: 'POST' })
    expect(bodyOf(init)).toEqual({ timeZone })
  })

  it('rejects with the reason when the email cannot be sent', async () => {
    stub(() =>
      Response.json({ error: 'The email could not be sent. Try again later' }, { status: 502 }),
    )
    await expect(resendInvitationEmail(eventId, invitation.id)).rejects.toThrow(
      'The email could not be sent. Try again later',
    )
  })
})

describe('fetchInvitation', () => {
  it('returns the invitation and its event for a link', async () => {
    const fetchMock = stub(() => Response.json({ invitation, event }))
    expect(await fetchInvitation('a/b c')).toEqual({ invitation, event })
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/invitations/a%2Fb%20c')
  })

  it('returns null for a link that is not valid', async () => {
    stub(() => Response.json({ error: 'Invitation not found' }, { status: 404 }))
    expect(await fetchInvitation('nope')).toBeNull()
  })

  it('rejects when the server fails', async () => {
    stub(() => Response.json({ error: 'Internal server error' }, { status: 500 }))
    await expect(fetchInvitation(invitation.token)).rejects.toBeInstanceOf(ApiError)
  })
})

describe('answerInvitation', () => {
  it('sends the answer and returns the invitation as it is now', async () => {
    const answered = { invitation: { ...invitation, status: 'accepted' as const }, event }
    const fetchMock = stub(() => Response.json(answered))
    const answer = { status: 'accepted' as const, firstName: 'Grace', lastName: '', phone: '' }

    expect(await answerInvitation(invitation.token, answer)).toEqual(answered)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(`/api/invitations/${invitation.token}`)
    expect(init).toMatchObject({ ...json, method: 'PATCH' })
    expect(bodyOf(init)).toEqual(answer)
  })

  it('rejects with the message for the guest when the event is full', async () => {
    stub(() => Response.json({ error: 'This event is full' }, { status: 409 }))
    const error = await answerInvitation(invitation.token, { status: 'accepted' }).catch(
      (e: unknown) => e,
    )
    expect(error).toMatchObject({ status: 409, messages: ['This event is full'] })
  })
})

describe('invitationLink', () => {
  it('is the page of the guest on this site', () => {
    expect(invitationLink('a/b')).toBe(`${window.location.origin}/rsvp/a%2Fb`)
  })
})
