import { describe, expect, it } from 'vitest'
import { toDashboardEvent, type ApiEvent } from '@/lib/events'
import { endOf, moveEndWithStart, todayForInput, toEventForm, toEventInput } from './eventForm'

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
  actualRevenue: null,
  cost: null,
})

describe('toEventForm', () => {
  it('fills the form with the event, in the formats the date and time inputs need', () => {
    expect(toEventForm(event)).toEqual({
      id: apiEvent.id,
      title: 'Annual Holiday Gala',
      description: 'Dinner, awards and dancing.',
      date: '2026-12-05',
      time: '09:05',
      endDate: '2026-12-05',
      endTime: '13:00',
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
      endDate: '',
      endTime: '',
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

  it('sends what the form holds, with each date and time as one moment', () => {
    expect(
      toEventInput({
        ...form,
        date: '2026-12-24',
        time: '18:30',
        endDate: '2026-12-25',
        endTime: '01:00',
      }),
    ).toEqual({
      title: 'Annual Holiday Gala',
      description: 'Dinner, awards and dancing.',
      location: 'Grand Ballroom',
      eventType: 'Social',
      startsAt: local(2026, 11, 24, 18, 30),
      endsAt: local(2026, 11, 25, 1, 0),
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

  it('takes an end time without an end date to be on the day the event starts', () => {
    const input = toEventInput({ ...form, date: '2026-12-24', endDate: '', endTime: '22:15' })
    expect(input.endsAt).toBe(local(2026, 11, 24, 22, 15))
  })

  it('sends no end, as null, for a form without an end time', () => {
    expect(toEventInput({ ...form, endDate: '', endTime: '' }).endsAt).toBeNull()
    // Also to take the end off an event that had one.
    expect(toEventInput({ ...form, endDate: '', endTime: '' }, event).endsAt).toBeNull()
    expect(toEventInput(toEventForm(bare), bare).endsAt).toBeNull()
  })

  it('sends the start and end of an edited event as they are when the form did not move them', () => {
    // An event from the API can start on a second; the form only holds minutes.
    const precise = toDashboardEvent({
      ...apiEvent,
      startsAt: new Date(2026, 11, 5, 9, 5, 42).toISOString(),
      endsAt: new Date(2026, 11, 5, 13, 0, 7).toISOString(),
    })
    const input = toEventInput({ ...toEventForm(precise), title: 'Winter Gala' }, precise)
    expect(input.startsAt).toBe(precise.startsAt)
    expect(input.endsAt).toBe(precise.endsAt)
  })

  it('sends a start and an end that the form did move', () => {
    const input = toEventInput({ ...form, time: '10:05', endTime: '14:30' }, event)
    expect(input.startsAt).toBe(local(2026, 11, 5, 10, 5))
    expect(input.endsAt).toBe(local(2026, 11, 5, 14, 30))
  })
})

describe('endOf', () => {
  it('is null without an end time, also when only an end date is given', () => {
    expect(endOf({ date: '2026-12-24', endDate: '', endTime: '' })).toBeNull()
    expect(endOf({ date: '2026-12-24', endDate: '2026-12-25', endTime: '' })).toBeNull()
    expect(endOf({ date: '2026-12-24' })).toBeNull()
  })
})

describe('moveEndWithStart', () => {
  const form = { date: '2026-12-05', time: '19:00', endDate: '2026-12-05', endTime: '23:00' }

  it('moves the end with the start, so the event keeps its length', () => {
    expect(moveEndWithStart(form, { ...form, date: '2026-12-06' })).toMatchObject({
      endDate: '2026-12-06',
      endTime: '23:00',
    })
    // Over midnight, onto the next day.
    expect(moveEndWithStart(form, { ...form, time: '21:30' })).toMatchObject({
      endDate: '2026-12-06',
      endTime: '01:30',
    })
  })

  it('leaves a form without an end, or with a start that is not complete, as it is', () => {
    const open = { ...form, endDate: '', endTime: '' }
    expect(moveEndWithStart(open, { ...open, date: '2026-12-06' })).toEqual({
      ...open,
      date: '2026-12-06',
    })
    // The date was emptied on the way to another one.
    expect(moveEndWithStart(form, { ...form, date: '' })).toEqual({ ...form, date: '' })
    expect(moveEndWithStart({ ...form, date: '' }, form)).toEqual(form)
  })
})

describe('todayForInput', () => {
  it('is the day on the viewer’s own clock, as a date input holds it', () => {
    expect(todayForInput(new Date(2026, 0, 9, 23, 59))).toBe('2026-01-09')
  })
})
