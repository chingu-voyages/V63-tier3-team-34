import { describe, expect, it } from 'vitest'
import { toDashboardEvent, type ApiEvent } from '@/lib/events'
import { toEventForm, toEventInput } from './eventForm'

// Built from local-time parts, so the expected dates and times hold in any timezone.
const local = (...parts: [number, number, number, number, number]) =>
  new Date(...parts).toISOString()

const apiEvent: ApiEvent = {
  id: 'ba34b75b-bd29-4ed8-944a-31ec5d690cd8',
  shareToken: 'N-BmF19VFtFEA6IPMJqotw',
  hostId: '0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11',
  title: 'Annual Holiday Gala',
  description: 'Dinner, awards and dancing.',
  location: 'Grand Ballroom',
  startsAt: local(2026, 11, 5, 9, 5),
  endsAt: local(2026, 11, 5, 13, 0),
  eventType: 'Social',
  imageUrl: 'https://images.example.com/gala.png',
  maxGuests: 30,
  admissionPrice: 19.99,
  actualRevenue: null,
  cost: null,
  isPublic: false,
  rsvpEnabled: true,
  isSample: false,
  createdAt: '2026-11-20T07:08:57.482Z',
  updatedAt: '2026-11-20T07:08:57.482Z',
}
const event = toDashboardEvent(apiEvent)
const bare = toDashboardEvent({
  ...apiEvent,
  description: null,
  location: null,
  endsAt: null,
  eventType: null,
  imageUrl: null,
  maxGuests: null,
  admissionPrice: null,
})

describe('toEventForm', () => {
  it('fills the form with the event, in the formats the date and time inputs need', () => {
    expect(toEventForm(event)).toEqual({
      id: apiEvent.id,
      title: 'Annual Holiday Gala',
      description: 'Dinner, awards and dancing.',
      date: '2026-12-05',
      time: '09:05',
      location: 'Grand Ballroom',
      eventType: 'Social',
      image: 'https://images.example.com/gala.png',
      maxGuests: 30,
      admissionPrice: 19.99,
      actualRevenue: null,
      cost: null,
      isPublic: false,
      rsvpEnabled: true,
    })
  })

  it('leaves the fields empty that the event has no value for', () => {
    expect(toEventForm(bare)).toMatchObject({
      description: '',
      location: '',
      eventType: 'Other',
      // Not the stand-in picture that is shown for an event without one.
      image: '',
      maxGuests: null,
      admissionPrice: null,
      actualRevenue: null,
      cost: null,
    })
  })
})

describe('toEventInput', () => {
  const form = toEventForm(event)

  it('sends what the form holds, with date and time as one moment', () => {
    expect(toEventInput({ ...form, date: '2026-12-24', time: '18:30' })).toEqual({
      title: 'Annual Holiday Gala',
      description: 'Dinner, awards and dancing.',
      location: 'Grand Ballroom',
      eventType: 'Social',
      startsAt: local(2026, 11, 24, 18, 30),
      imageUrl: 'https://images.example.com/gala.png',
      maxGuests: 30,
      admissionPrice: 19.99,
      actualRevenue: null,
      cost: null,
      isPublic: false,
      rsvpEnabled: true,
    })
  })

  it('sends null for an empty capacity and price, and an empty image link as it is', () => {
    const input = toEventInput({ ...form, image: '', maxGuests: null, admissionPrice: null })
    expect(input).toMatchObject({ imageUrl: '', maxGuests: null, admissionPrice: null })
  })

  it('leaves the end alone when the start of the edited event did not move', () => {
    expect(toEventInput({ ...form, title: 'Winter Gala' }, event)).not.toHaveProperty('endsAt')
  })

  it('moves the end with the start, so the edited event keeps its length', () => {
    const later = toEventInput({ ...form, date: '2026-12-06', time: '10:05' }, event)
    expect(later.startsAt).toBe(local(2026, 11, 6, 10, 5))
    expect(later.endsAt).toBe(local(2026, 11, 6, 14, 0))

    const earlier = toEventInput({ ...form, time: '08:05' }, event)
    expect(earlier.endsAt).toBe(local(2026, 11, 5, 12, 0))
  })

  it('sends no end for an event that has none', () => {
    const moved = toEventInput({ ...toEventForm(bare), date: '2026-12-06' }, bare)
    expect(moved).not.toHaveProperty('endsAt')
  })
})
