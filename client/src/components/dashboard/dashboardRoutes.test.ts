import { describe, expect, it } from 'vitest'
import {
  dashboardPath,
  eventPath,
  parseDashboardPath,
  sidebarPages,
  tabsOf,
} from './dashboardRoutes'

const id = 'ba34b75b-bd29-4ed8-944a-31ec5d690cd8'

describe('dashboard URLs', () => {
  it('gives every sidebar page a URL of its own that leads back to it', () => {
    const paths = sidebarPages.map(dashboardPath)
    expect(new Set(paths).size).toBe(sidebarPages.length)
    for (const page of sidebarPages) {
      expect(parseDashboardPath(dashboardPath(page))).toEqual({ page })
    }
    expect(dashboardPath('Dashboard')).toBe('/eventdashboard')
    expect(dashboardPath('My Events')).toBe('/eventdashboard/my-events')
  })

  it('gives an event, each of its tabs and its edit form a URL', () => {
    expect(eventPath(id)).toBe(`/eventdashboard/events/${id}`)
    expect(parseDashboardPath(eventPath(id))).toEqual({ page: 'Event Details', eventId: id })
    for (const tab of ['registrations', 'attendees', 'metrics'] as const) {
      expect(parseDashboardPath(eventPath(id, tab))).toEqual({
        page: 'Event Details',
        eventId: id,
        tab,
      })
    }
    expect(parseDashboardPath(eventPath(id, 'edit'))).toEqual({ page: 'Edit Event', eventId: id })
  })

  it('takes a trailing slash', () => {
    expect(parseDashboardPath('/eventdashboard/')).toEqual({ page: 'Dashboard' })
    expect(parseDashboardPath('/eventdashboard/my-events/')).toEqual({ page: 'My Events' })
    expect(parseDashboardPath(`${eventPath(id, 'metrics')}/`)).toMatchObject({ tab: 'metrics' })
  })

  it.each([
    '/eventdashboard/nowhere',
    '/eventdashboard/events',
    `/eventdashboard/events/${id}/guests`,
    `/eventdashboard/events/${id}/attendees/more`,
    '/eventdashboard/events/%E0%A4%A',
    '/eventdashboardx',
    '/events',
  ])('is no dashboard page for %s', (path) => {
    expect(parseDashboardPath(path)).toBeNull()
  })
})

describe('the tabs of an event', () => {
  it('has registrations for a public event only', () => {
    expect(tabsOf({ isPublic: true })).toEqual([
      'registrations',
      'attendees',
      'metrics',
      'insights',
    ])

    expect(tabsOf({ isPublic: false })).toEqual(['attendees', 'metrics', 'insights'])
  })
})
