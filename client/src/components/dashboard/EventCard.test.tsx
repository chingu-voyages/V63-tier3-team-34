import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import EventCard from './EventCard'

const event = {
  id: 'ba34b75b-bd29-4ed8-944a-31ec5d690cd8',
  title: 'Annual Holiday Gala',
  admissionPrice: 50,
  maxGuests: 120,
  date: 'Dec 05, 2999',
  time: '7:00 PM',
  location: 'Grand Ballroom',
  status: 'Upcoming' as const,
  image: '/event_pic.avif',
}

describe('EventCard', () => {
  it('marks a private event', () => {
    render(<EventCard event={{ ...event, isPublic: false }} />)
    expect(screen.getByText('Private')).toBeTruthy()
    expect(screen.getByText('Upcoming')).toBeTruthy()
  })

  it('says who can see a private event when its badge is hovered or focused', async () => {
    // The tooltip measures itself with this, which jsdom does not have.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    render(<EventCard event={{ ...event, isPublic: false }} />)
    expect(screen.queryByRole('tooltip')).toBeNull()

    fireEvent.focus(screen.getByText('Private'))
    expect((await screen.findByRole('tooltip')).textContent).toBe(
      'This event is only visible to you',
    )
    vi.unstubAllGlobals()
  })

  it('tells a guest of a private event that its guests can see it', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
    render(<EventCard event={{ ...event, isPublic: false }} hostedByYou={false} />)
    fireEvent.focus(screen.getByText('Private'))
    expect((await screen.findByRole('tooltip')).textContent).toBe(
      'Only the invited guests can see this event',
    )
    vi.unstubAllGlobals()
  })

  it.each([true, undefined])('has no mark for an event that is not private (%s)', (isPublic) => {
    render(<EventCard event={{ ...event, isPublic }} />)
    expect(screen.queryByText('Private')).toBeNull()
  })
})
