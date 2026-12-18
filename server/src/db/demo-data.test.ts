import { describe, expect, it } from 'vitest'
import { MAX_TEMPLATES_PER_HOST } from '../mail/email-template.js'
import { createEmailTemplateSchema } from '../schemas/email-templates-schema.js'
import { createEventSchema, eventIdParamsSchema } from '../schemas/events-schema.js'
import { buildDemoData, demoIds } from './demo-data.js'

const ownerId = '3f0c1c1e-6a52-4f0e-9d55-0d6f3c1f7a10'
const moments = ['2026-12-03T00:00:00Z', '2026-12-03T12:34:56Z', '2026-12-31T23:59:59Z']

describe.each(moments)('buildDemoData at %s', (moment) => {
  const now = new Date(moment)
  const data = buildDemoData(ownerId, now)

  it('only holds public events that the API would accept, in every status', () => {
    for (const event of data.events) {
      expect(event.isPublic, event.title).toBe(true)
      expect(eventIdParamsSchema.safeParse({ id: event.id }).success, event.title).toBe(true)
      const parsed = createEventSchema.safeParse({
        ...event,
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt!.toISOString(),
      })
      expect(parsed.error?.issues, event.title).toBeUndefined()
    }
    expect(data.events.some((event) => event.endsAt! <= now)).toBe(true)
    expect(data.events.some((event) => event.startsAt <= now && event.endsAt! > now)).toBe(true)
    expect(data.events.some((event) => event.startsAt > now)).toBe(true)
  })

  it('has more than a hundred events and people, none of them twice', () => {
    expect(data.events.length).toBeGreaterThanOrEqual(100)
    expect(data.users.length).toBeGreaterThanOrEqual(100)
    expect(new Set(data.events.map((event) => event.title)).size).toBe(data.events.length)
    expect(new Set(data.events.map((event) => event.id)).size).toBe(data.events.length)
    expect(new Set(data.users.map((user) => user.email)).size).toBe(data.users.length)
    expect(data.emailTemplates.length).toBeLessThanOrEqual(MAX_TEMPLATES_PER_HOST)

    const hosted = data.events.filter((event) => event.hostId === ownerId)
    expect(hosted.length).toBeGreaterThan(0)
    expect(hosted.length).toBeLessThan(data.events.length / 2)
  })

  it('only holds email templates that the API would accept', () => {
    for (const { name, subject, body } of data.emailTemplates) {
      const parsed = createEmailTemplateSchema.safeParse({ name, subject, body })
      expect(parsed.error?.issues, name).toBeUndefined()
    }
  })

  it('has the guest lists that the app would have made from the RSVPs', () => {
    const rsvpsByEvent = Map.groupBy(data.registrations, (rsvp) => rsvp.eventId)
    const guestsByEvent = Map.groupBy(data.invitations, (guest) => guest.eventId)
    for (const event of data.events) {
      const rsvps = rsvpsByEvent.get(event.id) ?? []
      const guests = guestsByEvent.get(event.id) ?? []
      const going = guests.filter((guest) => guest.status === 'accepted')

      expect(rsvps.map((rsvp) => rsvp.userId)).not.toContain(event.hostId)
      expect(new Set(rsvps.map((rsvp) => rsvp.userId)).size).toBe(rsvps.length)
      expect(new Set(guests.map((guest) => guest.email)).size).toBe(guests.length)
      expect(going.length, event.title).toBeLessThanOrEqual(event.maxGuests!)
      expect(going.map((guest) => guest.userId)).toEqual(
        rsvps.filter((rsvp) => rsvp.status === 'accepted').map((rsvp) => rsvp.userId),
      )
      for (const guest of guests) {
        expect(guest.createdAt! <= now).toBe(true)
        if (guest.respondedAt) expect(guest.respondedAt <= now).toBe(true)
        if (guest.checkedInAt) expect(guest.checkedInAt <= now).toBe(true)
      }
      for (const rsvp of rsvps) {
        expect(rsvp.createdAt! >= event.createdAt!).toBe(true)
        expect(rsvp.createdAt! <= now).toBe(true)
      }
    }
  })

  it('can be found again by the ids that a removal uses', () => {
    const ids = demoIds()
    expect(data.users.map((user) => user.id)).toEqual(ids.users)
    expect(data.events.map((event) => event.id)).toEqual(ids.events)
    expect(data.emailTemplates.map((template) => template.id)).toEqual(ids.emailTemplates)
  })
})
