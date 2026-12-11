import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { config } from '../config.js'
import type { EmailTemplate, Event, Invitation, User } from '../db/schema.js'

// Whether the server has a mail provider. Tests switch it off to get the server of a developer
// who has no Resend key.
const mail = vi.hoisted(() => ({ configured: true }))

vi.mock('../db/events-repo.js', () => ({
  findEventById: vi.fn(),
  OPEN_ENDED_EVENT_HOURS: 24,
}))
vi.mock('../db/invitations-repo.js', () => ({
  createInvitations: vi.fn(),
  findInvitationsByEventId: vi.fn(),
  findInvitationById: vi.fn(),
  findInvitationByEventAndUser: vi.fn(),
  findGuestAvatarUrls: vi.fn(),
  acceptAsGuest: vi.fn(),
  markInvitationsEmailed: vi.fn(),
  setInvitationCheckedIn: vi.fn(),
  countInvitationsEmailedSince: vi.fn(),
  deleteInvitation: vi.fn(),
  findInvitationByToken: vi.fn(),
  answerInvitationByToken: vi.fn(),
}))
vi.mock('../db/email-templates-repo.js', () => ({
  findEmailTemplate: vi.fn(),
}))
vi.mock('../mail/index.js', () => ({
  mailer: { send: vi.fn() },
  get mailConfigured() {
    return mail.configured
  },
}))
vi.mock('../db/sessions-repo.js', () => ({
  findUserBySessionId: vi.fn(),
}))

const { findEventById } = await import('../db/events-repo.js')
const {
  createInvitations,
  findInvitationsByEventId,
  findInvitationById,
  findInvitationByEventAndUser,
  findGuestAvatarUrls,
  acceptAsGuest,
  markInvitationsEmailed,
  setInvitationCheckedIn,
  countInvitationsEmailedSince,
  deleteInvitation,
  findInvitationByToken,
  answerInvitationByToken,
} = await import('../db/invitations-repo.js')
const { findEmailTemplate } = await import('../db/email-templates-repo.js')
const { mailer } = await import('../mail/index.js')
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

const event: Event = {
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

const invitation: Invitation = {
  id: '7a1f6a52-4b53-4b0e-9a3c-0d6c1f2b9e10',
  eventId: event.id,
  email: 'grace@example.com',
  firstName: 'Grace',
  lastName: 'Hopper',
  phone: null,
  status: 'pending',
  token: 'N-BmF19VFtFEA6IPMJqotw',
  respondedAt: null,
  userId: null,
  emailSentAt: null,
  checkedInAt: null,
  templateId: null,
  createdAt: new Date('2026-11-20T00:00:00Z'),
  updatedAt: new Date('2026-11-20T00:00:00Z'),
}

const alan: Invitation = {
  ...invitation,
  id: 'c0a8012e-0000-4000-8000-000000000002',
  email: 'alan@example.com',
  firstName: null,
  lastName: null,
  token: 'kq3ZcVbnT0O1p9u4mYx2Hg',
}

const template: EmailTemplate = {
  id: '5e0c1a52-9d1b-4c8e-8a3c-2f6c1f2b9e77',
  userId: host.id,
  name: 'Friends',
  subject: 'See you, {{name}}?',
  body: 'Dear {{name}}, come along!',
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
}

const linkOf = (guest: Invitation) => `${config.clientOrigin}/rsvp/${guest.token}`

const otherUserId = '11111111-1111-4111-8111-111111111111'
const sessionCookie = 'session=test-token'
const invitationsUrl = `/api/events/${event.id}/invitations`

const invite = (body: unknown) =>
  request(app)
    .post(invitationsUrl)
    .set('Cookie', sessionCookie)
    .send(body as object)

// A week before the event of these tests. Nobody is invited to, or answers for, an event that
// is over, so the clock is held where it is still to come. Only `Date` is faked.
const NOW = new Date('2026-11-24T12:00:00Z')
/** The same event, over since yesterday. */
const endedEvent: Event = {
  ...event,
  startsAt: new Date('2026-11-22T18:00:00Z'),
  endsAt: new Date('2026-11-23T18:00:00Z'),
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  vi.mocked(findEventById).mockReset().mockResolvedValue(event)
  vi.mocked(createInvitations).mockReset().mockResolvedValue([])
  vi.mocked(findInvitationsByEventId).mockReset()
  vi.mocked(findInvitationById).mockReset().mockResolvedValue(invitation)
  vi.mocked(findInvitationByEventAndUser).mockReset().mockResolvedValue(undefined)
  // Nobody on the guest list has an account with a picture, unless a test says so.
  vi.mocked(findGuestAvatarUrls).mockReset().mockResolvedValue(new Map())
  vi.mocked(acceptAsGuest).mockReset()
  // The database as it would answer: the same guests, now with the time of their email.
  vi.mocked(markInvitationsEmailed)
    .mockReset()
    .mockImplementation(async (ids, sentAt) =>
      [invitation, alan]
        .filter((guest) => ids.includes(guest.id))
        .map((guest) => ({ ...guest, emailSentAt: sentAt })),
    )
  vi.mocked(setInvitationCheckedIn).mockReset()
  vi.mocked(countInvitationsEmailedSince).mockReset().mockResolvedValue(0)
  vi.mocked(mailer.send).mockReset().mockResolvedValue()
  // The host has not written their own invitation, unless a test says so.
  vi.mocked(findEmailTemplate).mockReset().mockResolvedValue(undefined)
  mail.configured = true
  vi.mocked(deleteInvitation).mockReset()
  vi.mocked(findInvitationByToken).mockReset()
  vi.mocked(answerInvitationByToken).mockReset()
  // Any request that carries a session cookie is treated as the host being logged in.
  vi.mocked(findUserBySessionId).mockReset().mockResolvedValue(host)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('POST /api/events/:id/invitations', () => {
  it('invites guests and returns their invitations', async () => {
    vi.mocked(createInvitations).mockResolvedValue([invitation])
    const res = await invite({
      guests: [{ email: ' Grace@Example.com ', firstName: ' Grace ', lastName: 'Hopper' }],
    })
    expect(res.status).toBe(201)
    expect(createInvitations).toHaveBeenCalledWith(
      event.id,
      [{ email: 'grace@example.com', firstName: 'Grace', lastName: 'Hopper' }],
      null,
    )
    expect(res.body).toEqual({
      invitations: [
        {
          id: invitation.id,
          eventId: event.id,
          email: 'grace@example.com',
          firstName: 'Grace',
          lastName: 'Hopper',
          phone: null,
          status: 'pending',
          token: 'N-BmF19VFtFEA6IPMJqotw',
          respondedAt: null,
          userId: null,
          emailSentAt: expect.any(String),
          checkedInAt: null,
          templateId: null,
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
          avatarUrl: null,
        },
      ],
      alreadyInvited: [],
    })
  })

  it('accepts guests with only an email and stores blank names as null', async () => {
    await invite({
      guests: [
        { email: 'grace@example.com' },
        { email: 'alan@example.com', firstName: ' ', lastName: null },
      ],
    })
    expect(createInvitations).toHaveBeenCalledWith(
      event.id,
      [
        { email: 'grace@example.com' },
        { email: 'alan@example.com', firstName: null, lastName: null },
      ],
      null,
    )
  })

  it('stores a phone number as it was typed and a blank one as null', async () => {
    await invite({
      guests: [
        { email: 'grace@example.com', phone: ' +1 (555) 010-0199 ' },
        { email: 'alan@example.com', phone: ' ' },
      ],
    })
    expect(createInvitations).toHaveBeenCalledWith(
      event.id,
      [
        { email: 'grace@example.com', phone: '+1 (555) 010-0199' },
        { email: 'alan@example.com', phone: null },
      ],
      null,
    )
  })

  it('counts an email that appears twice in one request once, keeping the first entry', async () => {
    await invite({
      guests: [
        { email: 'grace@example.com', firstName: 'Grace' },
        { email: 'alan@example.com' },
        { email: 'GRACE@example.com', firstName: 'Other' },
      ],
    })
    expect(createInvitations).toHaveBeenCalledWith(
      event.id,
      [{ email: 'grace@example.com', firstName: 'Grace' }, { email: 'alan@example.com' }],
      null,
    )
  })

  it('emails the guests with the template the host picked, and keeps it on their invitations', async () => {
    vi.mocked(findEmailTemplate).mockResolvedValue(template)
    vi.mocked(createInvitations).mockResolvedValue([{ ...invitation, templateId: template.id }])
    const res = await invite({ guests: [{ email: 'grace@example.com' }], templateId: template.id })
    expect(res.status).toBe(201)
    expect(findEmailTemplate).toHaveBeenCalledWith(template.id, host.id)
    expect(createInvitations).toHaveBeenCalledWith(
      event.id,
      [{ email: 'grace@example.com' }],
      template.id,
    )
    const [message] = vi.mocked(mailer.send).mock.calls[0]![0]
    expect(message!.subject).toBe('See you, Grace?')
  })

  it('invites nobody with a template that is not the host’s', async () => {
    const res = await invite({ guests: [{ email: 'grace@example.com' }], templateId: template.id })
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Email template not found' })
    expect(createInvitations).not.toHaveBeenCalled()
    expect(mailer.send).not.toHaveBeenCalled()
  })

  it('refuses a templateId that is not an id', async () => {
    const res = await invite({ guests: [{ email: 'grace@example.com' }], templateId: 'friends' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['templateId must be a valid UUID'])
  })

  it('invites nobody to an event that has ended', async () => {
    vi.mocked(findEventById).mockResolvedValue(endedEvent)
    const res = await invite({ guests: [{ email: 'grace@example.com' }] })
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: 'This event has already ended' })
    expect(createInvitations).not.toHaveBeenCalled()
    expect(mailer.send).not.toHaveBeenCalled()
  })

  it('still invites to an event that has started and is not over', async () => {
    // No end time: taken to last 24 hours.
    vi.mocked(findEventById).mockResolvedValue({
      ...event,
      startsAt: new Date('2026-11-24T09:00:00Z'),
    })
    vi.mocked(createInvitations).mockResolvedValue([invitation])
    const res = await invite({ guests: [{ email: 'grace@example.com' }] })
    expect(res.status).toBe(201)
  })

  it('reports guests who were already invited instead of inviting them again', async () => {
    // The repo returns only the rows it created.
    vi.mocked(createInvitations).mockResolvedValue([invitation])
    const res = await invite({
      guests: [{ email: 'grace@example.com' }, { email: 'alan@example.com' }],
    })
    expect(res.status).toBe(201)
    expect(res.body.invitations).toHaveLength(1)
    expect(res.body.alreadyInvited).toEqual(['alan@example.com'])
  })

  it('does not let the host invite themselves, and then invites nobody', async () => {
    const res = await invite({
      guests: [{ email: 'grace@example.com' }, { email: ' Ada@Example.com ' }],
    })
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'You cannot invite yourself to your own event' })
    expect(createInvitations).not.toHaveBeenCalled()
    expect(mailer.send).not.toHaveBeenCalled()
  })

  it('emails every new guest their own link', async () => {
    vi.mocked(createInvitations).mockResolvedValue([invitation, alan])
    const before = Date.now()
    const res = await invite({ guests: [{ email: 'grace@example.com' }, { email: alan.email }] })

    expect(mailer.send).toHaveBeenCalledOnce()
    const messages = vi.mocked(mailer.send).mock.calls[0]![0]
    expect(messages.map((message) => message.to)).toEqual(['grace@example.com', alan.email])
    expect(messages[0]).toMatchObject({ subject: 'Ada Lovelace invited you to Kickoff' })
    expect(messages[0]!.text).toContain(linkOf(invitation))
    expect(messages[0]!.text).not.toContain(alan.token)
    expect(messages[1]!.text).toContain(linkOf(alan))

    expect(markInvitationsEmailed).toHaveBeenCalledWith([invitation.id, alan.id], expect.any(Date))
    for (const invited of res.body.invitations as { emailSentAt: string }[]) {
      expect(new Date(invited.emailSentAt).getTime()).toBeGreaterThanOrEqual(before)
    }
  })

  it('shows the date of the event in the time zone of the host', async () => {
    vi.mocked(createInvitations).mockResolvedValue([invitation])
    await invite({ guests: [{ email: 'grace@example.com' }], timeZone: 'America/New_York' })
    const [message] = vi.mocked(mailer.send).mock.calls[0]![0]
    expect(message!.text).toContain('Tuesday, December 1, 2026 at 1:00 PM EST')
  })

  it('does not email guests who were already invited', async () => {
    // The default: the repo created nothing, so everyone was invited before.
    const res = await invite({ guests: [{ email: 'grace@example.com' }] })
    expect(res.status).toBe(201)
    expect(res.body).toEqual({ invitations: [], alreadyInvited: ['grace@example.com'] })
    expect(mailer.send).not.toHaveBeenCalled()
    expect(countInvitationsEmailedSince).not.toHaveBeenCalled()
  })

  it('still invites the guests when their emails cannot be sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(createInvitations).mockResolvedValue([invitation])
    vi.mocked(mailer.send).mockRejectedValue(new Error('Resend refused the emails (500)'))
    const res = await invite({ guests: [{ email: 'grace@example.com' }] })
    expect(res.status).toBe(201)
    expect(res.body.invitations).toMatchObject([{ id: invitation.id, emailSentAt: null }])
    expect(markInvitationsEmailed).not.toHaveBeenCalled()
    expect(console.error).toHaveBeenCalled()
  })

  it('writes the links to the log instead when the server cannot send email', async () => {
    mail.configured = false
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.mocked(createInvitations).mockResolvedValue([invitation])
    const res = await invite({ guests: [{ email: 'grace@example.com' }] })
    expect(res.status).toBe(201)
    expect(res.body.invitations).toMatchObject([{ id: invitation.id, emailSentAt: null }])
    expect(mailer.send).not.toHaveBeenCalled()
    expect(log.mock.calls.flat().join('\n')).toContain(linkOf(invitation))
  })

  it('emails only as many guests as the host has left for the day', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(createInvitations).mockResolvedValue([invitation, alan])
    vi.mocked(countInvitationsEmailedSince).mockResolvedValue(99)
    const before = Date.now()
    const res = await invite({ guests: [{ email: 'grace@example.com' }, { email: alan.email }] })

    expect(res.status).toBe(201)
    const [hostId, since] = vi.mocked(countInvitationsEmailedSince).mock.calls[0]!
    expect(hostId).toBe(host.id)
    expect(before - since.getTime()).toBeGreaterThanOrEqual(24 * 60 * 60 * 1000 - 1000)
    expect(vi.mocked(mailer.send).mock.calls[0]![0].map((m) => m.to)).toEqual([invitation.email])
    expect(res.body.invitations).toMatchObject([
      { id: invitation.id, emailSentAt: expect.any(String) },
      { id: alan.id, emailSentAt: null },
    ])
  })

  it('emails nobody once the host has reached the limit for the day', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.mocked(createInvitations).mockResolvedValue([invitation])
    vi.mocked(countInvitationsEmailedSince).mockResolvedValue(100)
    const res = await invite({ guests: [{ email: 'grace@example.com' }] })
    expect(res.status).toBe(201)
    expect(res.body.invitations).toMatchObject([{ id: invitation.id, emailSentAt: null }])
    expect(mailer.send).not.toHaveBeenCalled()
  })

  it('rejects a request without a session', async () => {
    const res = await request(app)
      .post(invitationsUrl)
      .send({ guests: [{ email: 'grace@example.com' }] })
    expect(res.status).toBe(401)
    expect(createInvitations).not.toHaveBeenCalled()
  })

  it('refuses a user who is not the host', async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...event, hostId: otherUserId })
    const res = await invite({ guests: [{ email: 'grace@example.com' }] })
    expect(res.status).toBe(403)
    expect(createInvitations).not.toHaveBeenCalled()
  })

  it('returns 404 for an unknown event', async () => {
    vi.mocked(findEventById).mockResolvedValue(undefined)
    const res = await invite({ guests: [{ email: 'grace@example.com' }] })
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Event not found')
    expect(createInvitations).not.toHaveBeenCalled()
  })

  it('rejects an event id that is not a UUID', async () => {
    const res = await request(app)
      .post('/api/events/not-a-uuid/invitations')
      .set('Cookie', sessionCookie)
      .send({ guests: [{ email: 'grace@example.com' }] })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['id must be a valid UUID'])
  })

  const guestsError =
    'guests must be an array of 1 to 100 objects like { "email": "ada@example.com" }'

  it.each([
    ['a missing guests list', {}, [guestsError]],
    ['an empty guests list', { guests: [] }, [guestsError]],
    ['guests as a list of strings', { guests: ['grace@example.com'] }, [guestsError]],
    [
      'guests as one comma-separated string',
      { guests: 'a@example.com, b@example.com' },
      [guestsError],
    ],
    [
      'more than 100 guests',
      { guests: Array.from({ length: 101 }, (_, i) => ({ email: `guest${i}@example.com` })) },
      [guestsError],
    ],
    [
      'a guest without an email',
      { guests: [{ firstName: 'Grace' }] },
      ['guests: every guest needs an email'],
    ],
    [
      'an invalid email',
      { guests: [{ email: 'grace@example.com' }, { email: 'not-an-email' }] },
      ['guests: "not-an-email" is not a valid email address'],
    ],
    [
      'names that are not text or too long',
      { guests: [{ email: 'grace@example.com', firstName: 5, lastName: 'x'.repeat(101) }] },
      ['firstName must be a string', 'lastName must be at most 100 characters'],
    ],
    [
      'a phone number with letters in it',
      { guests: [{ email: 'grace@example.com', phone: 'call me' }] },
      ['phone must be a phone number, e.g. +1 555 010 0199'],
    ],
    [
      'a phone number that is too long',
      { guests: [{ email: 'grace@example.com', phone: '1'.repeat(31) }] },
      ['phone must be at most 30 characters'],
    ],
    [
      'a time zone that does not exist',
      { guests: [{ email: 'grace@example.com' }], timeZone: 'Mars/Olympus' },
      ['timeZone must be an IANA time zone, e.g. America/New_York'],
    ],
  ])('rejects %s', async (_name, body, details) => {
    const res = await invite(body)
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(details)
    expect(createInvitations).not.toHaveBeenCalled()
  })

  it('rejects a request without a JSON body', async () => {
    const res = await request(app).post(invitationsUrl).set('Cookie', sessionCookie)
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['Request body must be a JSON object'])
  })
})

describe('GET /api/events/:id/invitations', () => {
  it('returns the guest list to the host', async () => {
    const accepted = {
      ...invitation,
      id: 'c0a8012e-0000-4000-8000-000000000002',
      email: 'alan@example.com',
      status: 'accepted' as const,
    }
    vi.mocked(findInvitationsByEventId).mockResolvedValue([invitation, accepted])
    const res = await request(app).get(invitationsUrl).set('Cookie', sessionCookie)
    expect(res.status).toBe(200)
    expect(res.body.invitations.map((i: Invitation) => [i.email, i.status])).toEqual([
      ['grace@example.com', 'pending'],
      ['alan@example.com', 'accepted'],
    ])
    expect(findInvitationsByEventId).toHaveBeenCalledWith(event.id)
  })

  it('has the profile picture of a guest whose email is that of a user', async () => {
    const withAccount = { ...alan, userId: otherUserId }
    const withoutPicture = { ...invitation, userId: host.id }
    vi.mocked(findInvitationsByEventId).mockResolvedValue([withAccount, withoutPicture])
    vi.mocked(findGuestAvatarUrls).mockResolvedValue(
      new Map([[otherUserId, 'https://avatars.example.com/alan.png']]),
    )
    const res = await request(app).get(invitationsUrl).set('Cookie', sessionCookie)
    expect(res.body.invitations.map((i: { avatarUrl: unknown }) => i.avatarUrl)).toEqual([
      'https://avatars.example.com/alan.png',
      null,
    ])
    expect(findGuestAvatarUrls).toHaveBeenCalledWith([withAccount, withoutPicture])
  })

  it('returns an empty list when nobody is invited', async () => {
    vi.mocked(findInvitationsByEventId).mockResolvedValue([])
    const res = await request(app).get(invitationsUrl).set('Cookie', sessionCookie)
    expect(res.body).toEqual({ invitations: [] })
  })

  it('rejects a request without a session', async () => {
    const res = await request(app).get(invitationsUrl)
    expect(res.status).toBe(401)
    expect(findInvitationsByEventId).not.toHaveBeenCalled()
  })

  it.each([
    ['a user who is not the host', otherUserId],
    ['anyone when the event has no host', null],
  ])('hides the guest list from %s', async (_name, hostId) => {
    vi.mocked(findEventById).mockResolvedValue({ ...event, hostId })
    const res = await request(app).get(invitationsUrl).set('Cookie', sessionCookie)
    expect(res.status).toBe(403)
    expect(findInvitationsByEventId).not.toHaveBeenCalled()
  })

  it('returns 404 for an unknown event', async () => {
    vi.mocked(findEventById).mockResolvedValue(undefined)
    const res = await request(app).get(invitationsUrl).set('Cookie', sessionCookie)
    expect(res.status).toBe(404)
  })
})

describe('POST /api/events/:id/invitations/:invitationId/send', () => {
  const url = `${invitationsUrl}/${invitation.id}/send`
  const send = (body?: object) => {
    const req = request(app).post(url).set('Cookie', sessionCookie)
    return body ? req.send(body) : req
  }
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000)

  it('emails the guest their link again and returns the invitation', async () => {
    const before = Date.now()
    const res = await send()
    expect(res.status).toBe(200)
    expect(findInvitationById).toHaveBeenCalledWith(event.id, invitation.id)
    const messages = vi.mocked(mailer.send).mock.calls[0]![0]
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({ to: 'grace@example.com' })
    expect(messages[0]!.text).toContain(linkOf(invitation))
    expect(res.body).toMatchObject({ id: invitation.id, email: 'grace@example.com' })
    expect(new Date(res.body.emailSentAt).getTime()).toBeGreaterThanOrEqual(before)
  })

  it('sends the email of the template the guest was invited with', async () => {
    vi.mocked(findInvitationById).mockResolvedValue({ ...invitation, templateId: template.id })
    vi.mocked(findEmailTemplate).mockResolvedValue(template)
    await send()
    expect(findEmailTemplate).toHaveBeenCalledWith(template.id, host.id)
    const [message] = vi.mocked(mailer.send).mock.calls[0]![0]
    expect(message!.subject).toBe('See you, Grace?')
    expect(message!.text.startsWith('Dear Grace, come along!\n')).toBe(true)
    expect(message!.text).toContain(linkOf(invitation))
  })

  it('sends the built-in email to a guest invited without a template, or whose template is gone', async () => {
    await send()
    expect(findEmailTemplate).not.toHaveBeenCalled()
    expect(vi.mocked(mailer.send).mock.calls[0]![0][0]!.subject).toBe(
      'Ada Lovelace invited you to Kickoff',
    )
  })

  it('takes the time zone to show the date in', async () => {
    await send({ timeZone: 'Europe/Paris' })
    const [message] = vi.mocked(mailer.send).mock.calls[0]![0]
    expect(message!.text).toContain('7:00 PM GMT+1')
  })

  it('sends again to a guest who was emailed more than a minute ago', async () => {
    vi.mocked(findInvitationById).mockResolvedValue({ ...invitation, emailSentAt: minutesAgo(2) })
    const res = await send()
    expect(res.status).toBe(200)
    expect(mailer.send).toHaveBeenCalledOnce()
  })

  it('refuses to email a guest twice within a minute', async () => {
    vi.mocked(findInvitationById).mockResolvedValue({
      ...invitation,
      emailSentAt: minutesAgo(0.5),
    })
    const res = await send()
    expect(res.status).toBe(429)
    expect(res.body).toEqual({
      error: 'This guest was emailed a moment ago. Try again in a minute',
    })
    expect(mailer.send).not.toHaveBeenCalled()
  })

  it('refuses once the host has reached the limit for the day', async () => {
    vi.mocked(countInvitationsEmailedSince).mockResolvedValue(100)
    const res = await send()
    expect(res.status).toBe(429)
    expect(res.body.error).toBe(
      'You have reached the limit of 100 invitation emails in 24 hours. Try again later',
    )
    expect(mailer.send).not.toHaveBeenCalled()
  })

  it.each(['accepted', 'declined'] as const)(
    'does not email a guest who has %s',
    async (status) => {
      vi.mocked(findInvitationById).mockResolvedValue({ ...invitation, status })
      const res = await send()
      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'This guest has already answered' })
      expect(mailer.send).not.toHaveBeenCalled()
    },
  )

  it('answers 502 when the email cannot be sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(mailer.send).mockRejectedValue(new Error('Resend refused the emails (500)'))
    const res = await send()
    expect(res.status).toBe(502)
    expect(res.body).toEqual({ error: 'The email could not be sent. Try again later' })
    expect(markInvitationsEmailed).not.toHaveBeenCalled()
  })

  it('does not email a guest of an event that has ended', async () => {
    vi.mocked(findEventById).mockResolvedValue(endedEvent)
    const res = await send()
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: 'This event has already ended' })
    expect(mailer.send).not.toHaveBeenCalled()
  })

  it('answers 503 and writes the link to the log when the server cannot send email', async () => {
    mail.configured = false
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const res = await send()
    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: 'This server is not set up to send emails' })
    expect(log.mock.calls.flat().join('\n')).toContain(linkOf(invitation))
  })

  it('returns 404 when the event has no such invitation', async () => {
    vi.mocked(findInvitationById).mockResolvedValue(undefined)
    const res = await send()
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Invitation not found')
  })

  it('rejects a request without a session', async () => {
    const res = await request(app).post(url)
    expect(res.status).toBe(401)
    expect(mailer.send).not.toHaveBeenCalled()
  })

  it('refuses a user who is not the host', async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...event, hostId: otherUserId })
    const res = await send()
    expect(res.status).toBe(403)
    expect(mailer.send).not.toHaveBeenCalled()
  })

  it('rejects a time zone that does not exist', async () => {
    const res = await send({ timeZone: 'Mars/Olympus' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['timeZone must be an IANA time zone, e.g. America/New_York'])
    expect(mailer.send).not.toHaveBeenCalled()
  })
})

describe('PATCH /api/events/:id/invitations/:invitationId', () => {
  const url = `${invitationsUrl}/${invitation.id}`
  const checkIn = (body: unknown) =>
    request(app)
      .patch(url)
      .set('Cookie', sessionCookie)
      .send(body as object)
  const accepted: Invitation = {
    ...invitation,
    status: 'accepted',
    respondedAt: new Date('2026-11-21T00:00:00Z'),
  }
  const checkedIn: Invitation = { ...accepted, checkedInAt: new Date('2026-11-24T11:00:00Z') }

  beforeEach(() => {
    // The database as it would answer: the invitation with the time it was given.
    vi.mocked(setInvitationCheckedIn).mockImplementation(async (_eventId, _id, checkedInAt) => ({
      ...accepted,
      checkedInAt,
    }))
  })

  it('checks in a guest who accepted, and keeps the time', async () => {
    vi.mocked(findInvitationById).mockResolvedValue(accepted)
    const res = await checkIn({ checkedIn: true })
    expect(res.status).toBe(200)
    expect(res.body.invitation).toMatchObject({
      id: invitation.id,
      checkedInAt: NOW.toISOString(),
      avatarUrl: null,
    })
    expect(setInvitationCheckedIn).toHaveBeenCalledExactlyOnceWith(event.id, invitation.id, NOW)
  })

  it('checks a guest out again', async () => {
    vi.mocked(findInvitationById).mockResolvedValue(checkedIn)
    const res = await checkIn({ checkedIn: false })
    expect(res.status).toBe(200)
    expect(res.body.invitation.checkedInAt).toBeNull()
    expect(setInvitationCheckedIn).toHaveBeenCalledExactlyOnceWith(event.id, invitation.id, null)
  })

  it('keeps the time of a guest who is checked in already', async () => {
    vi.mocked(findInvitationById).mockResolvedValue(checkedIn)
    const res = await checkIn({ checkedIn: true })
    expect(res.status).toBe(200)
    expect(res.body.invitation.checkedInAt).toBe('2026-11-24T11:00:00.000Z')
    expect(setInvitationCheckedIn).not.toHaveBeenCalled()
  })

  it.each(['pending', 'declined'] as const)(
    'does not check in a guest whose answer is %s',
    async (status) => {
      vi.mocked(findInvitationById).mockResolvedValue({ ...invitation, status })
      const res = await checkIn({ checkedIn: true })
      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'Only a guest who accepted can be checked in' })
      expect(setInvitationCheckedIn).not.toHaveBeenCalled()
    },
  )

  it('refuses a guest who took their yes back while the request was on its way', async () => {
    vi.mocked(findInvitationById).mockResolvedValue(accepted)
    vi.mocked(setInvitationCheckedIn).mockResolvedValue(undefined)
    const res = await checkIn({ checkedIn: true })
    expect(res.status).toBe(409)
  })

  it('returns 404 when the event has no such invitation', async () => {
    vi.mocked(findInvitationById).mockResolvedValue(undefined)
    const res = await checkIn({ checkedIn: true })
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Invitation not found')
  })

  it('rejects a request without a session', async () => {
    const res = await request(app).patch(url).send({ checkedIn: true })
    expect(res.status).toBe(401)
    expect(setInvitationCheckedIn).not.toHaveBeenCalled()
  })

  it('refuses a user who is not the host', async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...event, hostId: otherUserId })
    const res = await checkIn({ checkedIn: true })
    expect(res.status).toBe(403)
    expect(setInvitationCheckedIn).not.toHaveBeenCalled()
  })

  it.each([
    ['a missing checkedIn', {}],
    ['a checkedIn that is not a boolean', { checkedIn: 'yes' }],
  ])('rejects %s', async (_name, body) => {
    const res = await checkIn(body)
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['checkedIn must be true or false'])
    expect(setInvitationCheckedIn).not.toHaveBeenCalled()
  })
})

describe('GET /api/events/:id/invitations/me', () => {
  const getMine = () => request(app).get(`${invitationsUrl}/me`).set('Cookie', sessionCookie)
  const grace: User = { ...host, id: otherUserId, email: invitation.email }

  it("gives a guest who is not the host their own invitation, with its link's token", async () => {
    vi.mocked(findUserBySessionId).mockResolvedValue(grace)
    vi.mocked(findInvitationByEventAndUser).mockResolvedValue({ ...invitation, userId: grace.id })

    const res = await getMine()
    expect(res.status).toBe(200)
    expect(res.body.invitation).toMatchObject({ id: invitation.id, token: invitation.token })
    expect(findInvitationByEventAndUser).toHaveBeenCalledExactlyOnceWith(event.id, grace.id)
  })

  it('answers null for a user who is not invited', async () => {
    vi.mocked(findUserBySessionId).mockResolvedValue(grace)
    const res = await getMine()
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ invitation: null })
  })

  it('answers 404 for an event that does not exist', async () => {
    vi.mocked(findEventById).mockResolvedValue(undefined)
    expect((await getMine()).status).toBe(404)
    expect(findInvitationByEventAndUser).not.toHaveBeenCalled()
  })

  it('needs a login', async () => {
    expect((await request(app).get(`${invitationsUrl}/me`)).status).toBe(401)
  })
})

describe('PUT /api/events/:id/invitations/me', () => {
  const url = `${invitationsUrl}/me`
  const attend = () => request(app).put(url).set('Cookie', sessionCookie)
  const own: Invitation = {
    ...invitation,
    id: 'c0a8012e-0000-4000-8000-000000000009',
    email: host.email,
    firstName: host.firstName,
    lastName: host.lastName,
    status: 'accepted',
    respondedAt: new Date('2026-11-21T00:00:00Z'),
    userId: host.id,
  }
  /** Runs the service's check against this state, as the repo does while the event is locked. */
  const givenSpot = (state: {
    maxGuests?: number | null
    existing?: Invitation
    otherAcceptedCount?: number
  }) =>
    vi.mocked(acceptAsGuest).mockImplementation(async (_eventId, _guest, check) => {
      check({
        event: { ...event, maxGuests: state.maxGuests ?? null },
        invitation: state.existing,
        otherAcceptedCount: state.otherAcceptedCount ?? 0,
      })
      return own
    })

  it('puts the host on the guest list of their own event as going, without an email', async () => {
    givenSpot({})
    vi.mocked(findGuestAvatarUrls).mockResolvedValue(
      new Map([[host.id, 'https://avatars.example.com/ada.png']]),
    )
    const res = await attend()
    expect(res.status).toBe(200)
    expect(res.body.invitation).toMatchObject({
      email: host.email,
      status: 'accepted',
      userId: host.id,
      avatarUrl: 'https://avatars.example.com/ada.png',
    })
    expect(acceptAsGuest).toHaveBeenCalledWith(
      event.id,
      { email: host.email, firstName: 'Ada', lastName: 'Lovelace', userId: host.id },
      expect.any(Function),
    )
    expect(mailer.send).not.toHaveBeenCalled()
  })

  it('works for an event that is not taking answers from guests', async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...event, rsvpEnabled: false })
    givenSpot({})
    expect((await attend()).status).toBe(200)
  })

  it('refuses when the event is full', async () => {
    givenSpot({ maxGuests: 2, otherAcceptedCount: 2 })
    const res = await attend()
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: 'This event is full' })
  })

  it('keeps the spot of a host who is already going, even when the event is full', async () => {
    givenSpot({ maxGuests: 2, otherAcceptedCount: 2, existing: own })
    expect((await attend()).status).toBe(200)
  })

  it('rejects a request without a session', async () => {
    const res = await request(app).put(url)
    expect(res.status).toBe(401)
    expect(acceptAsGuest).not.toHaveBeenCalled()
  })

  it('is for the host only', async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...event, hostId: otherUserId })
    const res = await attend()
    expect(res.status).toBe(403)
    expect(acceptAsGuest).not.toHaveBeenCalled()
  })

  it('returns 404 when the event is deleted meanwhile', async () => {
    vi.mocked(acceptAsGuest).mockResolvedValue(undefined)
    const res = await attend()
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Event not found' })
  })
})

describe('DELETE /api/events/:id/invitations/:invitationId', () => {
  const url = `${invitationsUrl}/${invitation.id}`

  it('removes the invitation and returns 204', async () => {
    vi.mocked(deleteInvitation).mockResolvedValue(true)
    const res = await request(app).delete(url).set('Cookie', sessionCookie)
    expect(res.status).toBe(204)
    expect(deleteInvitation).toHaveBeenCalledWith(event.id, invitation.id)
  })

  it('returns 404 when the event has no such invitation', async () => {
    vi.mocked(deleteInvitation).mockResolvedValue(false)
    const res = await request(app).delete(url).set('Cookie', sessionCookie)
    expect(res.status).toBe(404)
    expect(res.body.error).toBe('Invitation not found')
  })

  it('rejects a request without a session', async () => {
    const res = await request(app).delete(url)
    expect(res.status).toBe(401)
    expect(deleteInvitation).not.toHaveBeenCalled()
  })

  it('refuses a user who is not the host', async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...event, hostId: otherUserId })
    const res = await request(app).delete(url).set('Cookie', sessionCookie)
    expect(res.status).toBe(403)
    expect(deleteInvitation).not.toHaveBeenCalled()
  })

  it('rejects an invitation id that is not a UUID', async () => {
    const res = await request(app).delete(`${invitationsUrl}/nope`).set('Cookie', sessionCookie)
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['invitationId must be a valid UUID'])
    expect(deleteInvitation).not.toHaveBeenCalled()
  })
})

describe('GET /api/invitations/:token', () => {
  it('returns the invitation and its event without a login', async () => {
    vi.mocked(findInvitationByToken).mockResolvedValue({ invitation, event })
    const res = await request(app).get(`/api/invitations/${invitation.token}`)
    expect(res.status).toBe(200)
    expect(res.body.invitation).toMatchObject({ email: 'grace@example.com', status: 'pending' })
    expect(res.body.event).toMatchObject({ id: event.id, title: 'Kickoff' })
    expect(findInvitationByToken).toHaveBeenCalledWith(invitation.token)
    expect(findUserBySessionId).not.toHaveBeenCalled()
  })

  it('returns 404 for an unknown token', async () => {
    vi.mocked(findInvitationByToken).mockResolvedValue(undefined)
    const res = await request(app).get('/api/invitations/nope')
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Invitation not found' })
  })
})

describe('PATCH /api/invitations/:token', () => {
  const url = `/api/invitations/${invitation.token}`

  /** Makes the repo behave as if the database held this state, and apply what the service decides. */
  function givenState(state: {
    invitation?: Partial<Invitation>
    event?: Partial<Event>
    otherAcceptedCount?: number
  }) {
    const current = {
      invitation: { ...invitation, ...state.invitation },
      event: { ...event, ...state.event },
      otherAcceptedCount: state.otherAcceptedCount ?? 0,
    }
    vi.mocked(answerInvitationByToken).mockImplementation(async (_token, decide) => ({
      invitation: { ...current.invitation, ...decide(current) },
      event: current.event,
    }))
  }

  it('accepts an invitation without a login', async () => {
    givenState({})
    const before = Date.now()
    const res = await request(app).patch(url).send({ status: 'accepted' })
    expect(res.status).toBe(200)
    expect(res.body.invitation.status).toBe('accepted')
    expect(res.body.invitation.firstName).toBe('Grace')
    expect(new Date(res.body.invitation.respondedAt).getTime()).toBeGreaterThanOrEqual(before)
    expect(res.body.event.id).toBe(event.id)
    expect(vi.mocked(answerInvitationByToken).mock.calls[0]![0]).toBe(invitation.token)
    expect(findUserBySessionId).not.toHaveBeenCalled()
  })

  it('declines an invitation', async () => {
    givenState({})
    const res = await request(app).patch(url).send({ status: 'declined' })
    expect(res.status).toBe(200)
    expect(res.body.invitation.status).toBe('declined')
  })

  it('lets the guest fill in or clear their name while answering', async () => {
    givenState({ invitation: { firstName: null, lastName: 'Old' } })
    const res = await request(app)
      .patch(url)
      .send({ status: 'accepted', firstName: ' Grace ', lastName: '' })
    expect(res.body.invitation).toMatchObject({ firstName: 'Grace', lastName: null })
  })

  it('lets the guest give a phone number, and keeps the one on file when none is sent', async () => {
    givenState({ invitation: { phone: '555 0100' } })
    const kept = await request(app).patch(url).send({ status: 'accepted' })
    expect(kept.body.invitation.phone).toBe('555 0100')
    const changed = await request(app).patch(url).send({ status: 'accepted', phone: '555 0199' })
    expect(changed.body.invitation.phone).toBe('555 0199')
    const cleared = await request(app).patch(url).send({ status: 'accepted', phone: '' })
    expect(cleared.body.invitation.phone).toBeNull()
  })

  it('keeps the invitation out of the account of a signed-in guest with another email', async () => {
    givenState({})
    const res = await request(app)
      .patch(url)
      .set('Cookie', sessionCookie)
      .send({ status: 'accepted' })
    expect(res.status).toBe(200)
    expect(res.body.invitation).toMatchObject({ status: 'accepted', userId: null })
    // Nobody is looked up: the answer is the invited guest's, whoever sends it.
    expect(findUserBySessionId).not.toHaveBeenCalled()
  })

  it('keeps the account of the invited email when someone else answers', async () => {
    givenState({ invitation: { userId: otherUserId, status: 'accepted' } })
    const res = await request(app)
      .patch(url)
      .set('Cookie', sessionCookie)
      .send({ status: 'declined' })
    expect(res.body.invitation).toMatchObject({ userId: otherUserId, status: 'declined' })
  })

  it('lets a guest change their answer', async () => {
    givenState({ invitation: { status: 'accepted' } })
    const res = await request(app).patch(url).send({ status: 'declined' })
    expect(res.body.invitation.status).toBe('declined')
  })

  it('accepts while there is a free spot', async () => {
    givenState({ event: { maxGuests: 2 }, otherAcceptedCount: 1 })
    const res = await request(app).patch(url).send({ status: 'accepted' })
    expect(res.status).toBe(200)
  })

  it('refuses to accept when the event is full', async () => {
    givenState({ event: { maxGuests: 2 }, otherAcceptedCount: 2 })
    const res = await request(app).patch(url).send({ status: 'accepted' })
    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: 'This event is full' })
  })

  it('still lets a guest decline when the event is full', async () => {
    givenState({ event: { maxGuests: 2 }, otherAcceptedCount: 2 })
    const res = await request(app).patch(url).send({ status: 'declined' })
    expect(res.status).toBe(200)
  })

  it('keeps the spot of a guest who had already accepted', async () => {
    givenState({
      invitation: { status: 'accepted' },
      event: { maxGuests: 1 },
      otherAcceptedCount: 1,
    })
    const res = await request(app).patch(url).send({ status: 'accepted', firstName: 'Grace' })
    expect(res.status).toBe(200)
  })

  it.each(['accepted', 'declined'])(
    'refuses %s when the event is not taking responses',
    async (status) => {
      givenState({ event: { rsvpEnabled: false } })
      const res = await request(app).patch(url).send({ status })
      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'This event is not taking responses' })
    },
  )

  it.each([
    ['pending', 'accepted'],
    ['declined', 'accepted'],
    ['accepted', 'declined'],
  ] as const)(
    'refuses a guest who is %s and answers %s once the event has ended',
    async (current, status) => {
      givenState({
        invitation: { status: current },
        event: { startsAt: endedEvent.startsAt, endsAt: endedEvent.endsAt },
      })
      const res = await request(app).patch(url).send({ status })
      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'This event has already ended' })
    },
  )

  it('still takes an answer while the event is going on', async () => {
    givenState({ event: { startsAt: new Date('2026-11-24T09:00:00Z') } })
    const res = await request(app).patch(url).send({ status: 'accepted' })
    expect(res.status).toBe(200)
  })

  it('checks out a guest who was checked in and now declines', async () => {
    const checkedInAt = new Date('2026-11-24T11:00:00Z')
    givenState({ invitation: { status: 'accepted', checkedInAt } })
    const kept = await request(app).patch(url).send({ status: 'accepted' })
    expect(kept.body.invitation.checkedInAt).toBe(checkedInAt.toISOString())
    const declined = await request(app).patch(url).send({ status: 'declined' })
    expect(declined.body.invitation.checkedInAt).toBeNull()
  })

  it('returns 404 for an unknown token', async () => {
    vi.mocked(answerInvitationByToken).mockResolvedValue(undefined)
    const res = await request(app).patch('/api/invitations/nope').send({ status: 'accepted' })
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Invitation not found' })
  })

  it.each([
    ['a missing status', {}, ['status must be accepted or declined']],
    ['pending as a status', { status: 'pending' }, ['status must be accepted or declined']],
    [
      'a name that is not text',
      { status: 'accepted', firstName: 5 },
      ['firstName must be a string'],
    ],
    [
      'a phone number that is not one',
      { status: 'accepted', phone: 'abc' },
      ['phone must be a phone number, e.g. +1 555 010 0199'],
    ],
  ])('rejects %s', async (_name, body, details) => {
    const res = await request(app).patch(url).send(body)
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(details)
    expect(answerInvitationByToken).not.toHaveBeenCalled()
  })

  it('cannot change the email, event or token of an invitation', async () => {
    givenState({})
    const res = await request(app).patch(url).send({
      status: 'accepted',
      email: 'evil@example.com',
      eventId: otherUserId,
      token: 'x',
      userId: otherUserId,
      emailSentAt: '2026-11-21T00:00:00Z',
    })
    expect(res.body.invitation).toMatchObject({
      email: 'grace@example.com',
      eventId: event.id,
      token: invitation.token,
      userId: null,
      emailSentAt: null,
    })
  })
})
