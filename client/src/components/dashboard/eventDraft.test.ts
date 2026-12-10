import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeIndexedDB } from '@/test-indexeddb'
import type { EventData } from './CreateEvent'
import {
  discardEventDraft,
  hasEventDraft,
  loadDraftImage,
  readEventDraft,
  saveEventDraft,
} from './eventDraft'

const event: EventData = {
  title: 'Launch Party',
  description: 'Drinks and demos.',
  date: '2999-03-04',
  time: '18:30',
  location: 'HQ',
  eventType: 'Workshop',
  image: '',
  maxGuests: 40,
  admissionPrice: 12.5,
  isPublic: false,
  rsvpEnabled: true,
  invitedGuests: [
    { firstName: 'Grace', lastName: 'Hopper', email: 'grace@example.com', phone: '555 0100' },
  ],
  coordinates: { lat: 25.76, lon: -80.19 },
}

const photo = new File(['image bytes'], 'launch.png', { type: 'image/png', lastModified: 1234 })

beforeEach(() => {
  sessionStorage.clear()
  vi.stubGlobal('indexedDB', fakeIndexedDB())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the draft of an event that a guest set up', () => {
  it('is not there until one is kept', async () => {
    expect(readEventDraft()).toBeNull()
    expect(hasEventDraft()).toBe(false)
    expect(await loadDraftImage()).toBeNull()
  })

  it('keeps everything that was filled in', async () => {
    await saveEventDraft(event, null)
    expect(hasEventDraft()).toBe(true)
    expect(readEventDraft()).toEqual({ event, image: 'none' })
    // Reading does not use it up: a reload finds it again.
    expect(readEventDraft()).toEqual({ event, image: 'none' })
  })

  it('keeps the picture that was picked, as the file it was', async () => {
    await saveEventDraft(event, photo)
    expect(readEventDraft()).toEqual({ event, image: 'kept' })

    const kept = (await loadDraftImage())!
    expect(kept).toBeInstanceOf(File)
    expect([kept.name, kept.type, kept.lastModified]).toEqual(['launch.png', 'image/png', 1234])
    expect(await kept.text()).toBe('image bytes')
  })

  it('drops the picture of an earlier draft when the next one has none', async () => {
    await saveEventDraft(event, photo)
    await saveEventDraft({ ...event, title: 'Second try' }, null)
    expect(readEventDraft()).toMatchObject({ event: { title: 'Second try' }, image: 'none' })
    expect(await loadDraftImage()).toBeNull()
  })

  it('still keeps the values when the browser cannot store the picture', async () => {
    vi.stubGlobal('indexedDB', undefined)
    await saveEventDraft(event, photo)
    expect(readEventDraft()).toEqual({ event, image: 'lost' })
    expect(await loadDraftImage()).toBeNull()
  })

  it('carries on without a draft when the browser stores nothing at all', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    })
    await expect(saveEventDraft(event, null)).resolves.toBeUndefined()
    vi.restoreAllMocks()
    expect(readEventDraft()).toBeNull()
  })

  it.each(['not json', '{"event":{}}', '{"event":{"title":"x"},"image":"somewhere"}', '[]', '7'])(
    'ignores %s in its place',
    (stored) => {
      sessionStorage.setItem('eventai:event-draft', stored)
      expect(readEventDraft()).toBeNull()
    },
  )

  it('is forgotten, picture included, once it is discarded', async () => {
    await saveEventDraft(event, photo)
    discardEventDraft()
    expect(readEventDraft()).toBeNull()
    await vi.waitFor(async () => expect(await loadDraftImage()).toBeNull())
  })
})
