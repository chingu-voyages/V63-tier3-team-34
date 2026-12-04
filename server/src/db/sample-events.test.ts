import { describe, expect, it } from 'vitest'
import { createEventSchema } from '../schemas/events-schema.js'
import { inviteGuestsSchema } from '../schemas/invitations-schema.js'
import { buildSampleEvents } from './sample-events.js'

// Early and late in the day, because the dates are built from the UTC day of `now`.
const moments = ['2026-12-03T00:00:00Z', '2026-12-03T12:34:56Z', '2026-12-31T23:59:59Z']

describe.each(moments)('buildSampleEvents at %s', (moment) => {
  const now = new Date(moment)
  const samples = buildSampleEvents(now)

  it('has past, ongoing and upcoming events', () => {
    const past = samples.filter((event) => event.endsAt! < now)
    const upcoming = samples.filter((event) => event.startsAt > now)
    const ongoing = samples.filter((event) => event.startsAt <= now && event.endsAt! >= now)
    expect(past.length).toBeGreaterThan(0)
    expect(ongoing.length).toBeGreaterThan(0)
    expect(upcoming.length).toBeGreaterThan(0)
    expect(past.length + ongoing.length + upcoming.length).toBe(samples.length)
  })

  it('only holds events that the API would accept', () => {
    for (const { guests, isSample, ...event } of samples) {
      // Not something a client can send: only the seed marks an event as a sample.
      expect(isSample, event.title).toBe(true)
      const input = {
        ...event,
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt!.toISOString(),
      }
      const parsed = createEventSchema.safeParse(input)
      expect(parsed.error?.issues, event.title).toBeUndefined()
      // Nothing is trimmed, rounded or dropped on the way in.
      expect(parsed.data, event.title).toEqual(event)

      if (guests.length === 0) continue
      const invited = inviteGuestsSchema.safeParse({
        guests: guests.map(({ email, firstName, lastName }) => ({ email, firstName, lastName })),
      })
      expect(invited.error?.issues, event.title).toBeUndefined()
      // No duplicate or re-cased emails, which the (event, email) unique index would reject.
      expect(invited.data!.guests.map((guest) => guest.email)).toEqual(
        guests.map((guest) => guest.email),
      )
    }
  })

  it('gives every event a different title', () => {
    const titles = samples.map((event) => event.title)
    expect(new Set(titles).size).toBe(titles.length)
  })

  it('never has more accepted guests than the event allows, or an answer from the future', () => {
    for (const event of samples) {
      const accepted = event.guests.filter((guest) => guest.status === 'accepted')
      expect(accepted.length).toBeLessThanOrEqual(event.maxGuests!)
      for (const guest of event.guests) {
        if (guest.status === 'pending') expect(guest.respondedAt).toBeNull()
        else expect(guest.respondedAt!.getTime()).toBeLessThanOrEqual(now.getTime())
      }
    }
  })
})
