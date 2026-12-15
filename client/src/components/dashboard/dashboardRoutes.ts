/** The tabs of an event's page, for its host. */
export const eventTabs = ['registrations', 'attendees', 'metrics', 'insights'] as const
export type EventTab = (typeof eventTabs)[number]

/**
 * The host's tabs of an event. A private event takes no registrations: its guests are invited
 * by email only, so it has no Registrations tab.
 */
export function tabsOf(event: { isPublic?: boolean }): EventTab[] {
  return event.isPublic === false ? ['attendees', 'metrics', 'insights'] : [...eventTabs]
}

/** Where the dashboard lives. Each of its pages, and each tab of an event, has a URL under it. */
export const DASHBOARD_PATH = '/eventdashboard'

/** The pages in the dashboard's sidebar, by the path after `DASHBOARD_PATH`. */
const sidebarPaths = {
  Dashboard: '',
  'My Events': '/my-events',
  Attending: '/attending',
  'Create Event': '/create',
  'Email Templates': '/email-templates',
  Analytics: '/analytics',
  Financial: '/financial',
  Settings: '/settings',
} as const

export type SidebarPage = keyof typeof sidebarPaths
export const sidebarPages = Object.keys(sidebarPaths) as SidebarPage[]

export type DashboardRoute =
  | { page: SidebarPage }
  /** `tab` is left out when the URL names none: the event's first tab is shown. */
  | { page: 'Event Details'; eventId: string; tab?: EventTab }
  | { page: 'Edit Event'; eventId: string }

export const dashboardPath = (page: SidebarPage): string => DASHBOARD_PATH + sidebarPaths[page]

/** The page of one event, or one of its tabs, or its edit form. */
export const eventPath = (eventId: string, sub?: EventTab | 'edit'): string =>
  `${DASHBOARD_PATH}/events/${encodeURIComponent(eventId)}${sub ? `/${sub}` : ''}`

/** Which dashboard page a path is, or null when it is none of them. */
export function parseDashboardPath(pathname: string): DashboardRoute | null {
  if (pathname !== DASHBOARD_PATH && !pathname.startsWith(`${DASHBOARD_PATH}/`)) return null
  // Without a trailing slash, so that /eventdashboard/my-events/ is My Events too.
  const rest = pathname.slice(DASHBOARD_PATH.length).replace(/\/+$/, '')

  const sidebarPage = sidebarPages.find((page) => sidebarPaths[page] === rest)
  if (sidebarPage) return { page: sidebarPage }

  const [, section, rawId, sub, ...more] = rest.split('/')
  if (section !== 'events' || !rawId || more.length > 0) return null
  let eventId: string
  try {
    eventId = decodeURIComponent(rawId)
  } catch {
    return null
  }
  if (sub === undefined) return { page: 'Event Details', eventId }
  if (sub === 'edit') return { page: 'Edit Event', eventId }
  const tab = eventTabs.find((name) => name === sub)
  return tab ? { page: 'Event Details', eventId, tab } : null
}
