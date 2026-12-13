import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  CalendarDays,
  LayoutDashboard,
  Calendar,
  ChartNoAxesCombined,
  Plus,
  Settings,
  Users,
  // MapPin,
  // Clock,
  CheckCircle2,
  PlayCircle,
  LogOut,
  // ArrowRight,
  Mail,
  Search,
  Menu,
  X,
} from 'lucide-react'
import StatCard from './StatCard'
import EventCard, { EventCardSkeleton } from './EventCard'
import { exampleUsers } from './exampleUsers'
import CreateEvent from './CreateEvent'
import MyEvents from './MyEvents'
import type { EventData } from './CreateEvent'
import type { InvitedGuest } from './CreateEvent'
import EventAnalytics from './EventAnalytics'
import type { Attendee } from '../../types/event'
import EventDetails, { EventDetailsSkeleton } from './EventDetails'
import MyInvitations from './Invitations'
import type { Event, InvitationResponse } from '../../types/event'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { useAuth, type User } from '@/lib/auth'
import {
  createEvent,
  deleteEvent,
  fetchEvent,
  fetchAllEvents,
  fetchMyEvents,
  toDashboardEvent,
  type ApiEventStatus,
  type EventList,
  updateEvent,
} from '@/lib/events'
import { toEventForm, toEventInput } from './eventForm'
import { discardEventDraft, readEventDraft } from './eventDraft'
import DashboardBanner from './DashboardBanner'

type EventFilter = 'All' | 'Upcoming' | 'Ongoing' | 'Past'

const statusParam: Record<EventFilter, ApiEventStatus | undefined> = {
  All: undefined,
  Upcoming: 'upcoming',
  Ongoing: 'ongoing',
  Past: 'past',
}

const EVENTS_PER_PAGE = 12
// How long to wait after the last keystroke before searching.
const SEARCH_DELAY_MS = 300

/** Which request the events on screen came from, and what the server said about the list. */
interface LoadedList {
  queryKey: string
  filterKey: string
  failed: boolean
  total: number
  totalPages: number
}

/** Hosts only: App.tsx wraps this page in `<RequireAuth>`, which passes in the signed-in user. */
export default function EventsDashboard({ account }: { account: User }) {
  const { logout } = useAuth()
  const navigate = useNavigate()
  // One page of the signed-in user's own events, from GET /api/events: the server does the
  // paging, the status filter and the search. Changes made on this page (edits, attendees,
  // check-ins) are still kept in this state only and are not saved to the server.
  const [events, setEvents] = useState<Event[]>([])
  const [loaded, setLoaded] = useState<LoadedList | null>(null)
  // Counts of all the user's events by status. Kept while another page or filter loads.
  const [counts, setCounts] = useState<EventList['counts'] | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)

  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null)
  // The details page reads its event from GET /api/events/:id every time it is opened.
  // `detailsOpened` counts the times it was opened (or retried), `detailsLoaded` is the answer.
  const [detailsOpened, setDetailsOpened] = useState(0)
  // Which list of events is loaded: "Dashboard" has all of the user's events, sample events
  // included; "My Events" only has the ones the user created. It is also where the pages that
  // are opened from a list (details, edit) go back to.
  const [eventsView, setEventsView] = useState<'Dashboard' | 'My Events'>('Dashboard')
  const [detailsLoaded, setDetailsLoaded] = useState<{
    key: string
    result: 'ready' | 'missing' | 'failed'
  } | null>(null)
  // `search` is what is typed; `searchQuery` follows it after a pause and is what is asked for.
  const [search, setSearch] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [statusFilter, setStatusFilter] = useState<EventFilter>('All')
  // The event a visitor set up as a guest ("Try Demo") before signing in. It is waiting in the
  // browser, and the dashboard opens on the form with it, ready to be saved.
  const [draft, setDraft] = useState(readEventDraft)
  const [selection, setSelectionState] = useState(draft ? 'Create Event' : 'Dashboard')
  /** Opens another page of the dashboard. */
  const setSelection = (next: string) => {
    setSelectionState(next)
    // The draft is done with once its form is left, saved or not. Until then it stays in the
    // browser, so reloading the page does not lose it.
    if (draft && next !== 'Create Event') {
      setDraft(null)
      discardEventDraft()
    }
  }
  const [currentPage, setCurrentPage] = useState(1)
  const [showSuccessModal, setShowSuccessModal] = useState(false)
  // The ids of the events this user is invited to. The API cannot list those yet, so there are
  // none and "My Invitations" stays empty.
  const [invitationIds, setInvitationIds] = useState<string[]>([])
  const [analyticsEvents, setAnalyticsEvents] = useState<Event[]>([])
  const [analyticsLoading, setAnalyticsLoading] = useState(false)
  const [analyticsError, setAnalyticsError] = useState(false)
  const [analyticsRetry, setAnalyticsRetry] = useState(0)

  const availableUsers: InvitedGuest[] = exampleUsers

  // Attendees are still local data with numeric ids (the API's invitations are not used here
  // yet), so the signed-in account answers invitations under a stand-in id.
  const user = {
    id: 428,
    firstName: account.firstName,
    lastName: account.lastName,
    email: account.email,
  }
  const fullName = `${account.firstName} ${account.lastName}`.trim()

  // What is being asked for. The events on screen belong to it once `loaded` has the same key,
  // so the loading state never has to be set by hand when the page, filter or search changes.
  const filterKey = `${eventsView}|${statusFilter}|${searchQuery}`
  // Nothing narrows the list down, so an empty result means there are no events at all.
  const unfiltered = statusFilter === 'All' && searchQuery === ''
  const queryKey = `${filterKey}|${currentPage}|${loadAttempt}`
  const eventsState: 'loading' | 'ready' | 'error' =
    loaded?.queryKey !== queryKey ? 'loading' : loaded.failed ? 'error' : 'ready'
  // The totals of the list on screen. They stay while another page of the same list loads.
  const totals = loaded && !loaded.failed && loaded.filterKey === filterKey ? loaded : null
  const totalPages = totals?.totalPages ?? 0

  useEffect(() => {
    let cancelled = false

    const requestOptions = {
      page: currentPage,
      pageSize: EVENTS_PER_PAGE,
      status: statusParam[statusFilter],
      search: searchQuery || undefined,
    }

    const request =
      eventsView === 'Dashboard' ? fetchAllEvents(requestOptions) : fetchMyEvents(requestOptions)

    request
      .then((list) => {
        if (cancelled) return

        const { total, totalPages: pages } = list.pagination

        if (list.events.length === 0 && pages > 0) {
          setCurrentPage(pages)
          return
        }

        setEvents(list.events.map((event) => toDashboardEvent(event)))
        setCounts(list.counts)

        setLoaded({
          queryKey,
          filterKey,
          failed: false,
          total,
          totalPages: pages,
        })
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({
            queryKey,
            filterKey,
            failed: true,
            total: 0,
            totalPages: 0,
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [currentPage, statusFilter, searchQuery, eventsView, queryKey, filterKey])

  useEffect(() => {
    if (selection !== 'Analytics') return

    let cancelled = false

    const loadAllAnalyticsEvents = async () => {
      setAnalyticsLoading(true)
      setAnalyticsError(false)

      try {
        const pageSize = 100

        // Fetch the first page
        const firstPage = await fetchMyEvents({
          page: 1,
          pageSize,
        })

        // Determine how many pages exist
        const totalPages = firstPage.pagination.totalPages

        // Fetch all remaining pages
        const remainingPages = await Promise.all(
          Array.from({ length: Math.max(0, totalPages - 1) }, (_, index) =>
            fetchMyEvents({
              page: index + 2,
              pageSize,
            }),
          ),
        )

        // Combine all events into one array
        const allApiEvents = [...firstPage.events, ...remainingPages.flatMap((page) => page.events)]

        // Convert API events into your frontend Event type
        const convertedEvents = allApiEvents.map((event) => toDashboardEvent(event))

        if (!cancelled) {
          setAnalyticsEvents(convertedEvents)
        }
      } catch (error) {
        console.error('Failed to load analytics events:', error)

        if (!cancelled) {
          setAnalyticsError(true)
        }
      } finally {
        if (!cancelled) {
          setAnalyticsLoading(false)
        }
      }
    }

    void loadAllAnalyticsEvents()

    return () => {
      cancelled = true
    }
  }, [selection, analyticsRetry])

  useEffect(() => {
    const next = search.trim()
    if (next === searchQuery) return
    const timer = setTimeout(() => {
      setSearchQuery(next)
      setCurrentPage(1)
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [search, searchQuery])

  const retryLoadingEvents = () => setLoadAttempt((attempt) => attempt + 1)

  // As with the list above: the details are loading until an answer for this key has arrived.
  const selectedEventId = selectedEvent?.id
  const detailsKey = `${selectedEventId}|${detailsOpened}`
  const detailsState = detailsLoaded?.key !== detailsKey ? 'loading' : detailsLoaded.result

  useEffect(() => {
    if (!selectedEventId) return
    let cancelled = false
    fetchEvent(selectedEventId)
      .then((fresh) => {
        if (cancelled) return
        if (!fresh) {
          setDetailsLoaded({ key: detailsKey, result: 'missing' })
          return
        }
        const event = toDashboardEvent(fresh)
        // Attendees are local data that the API does not return, so they are carried over.
        setSelectedEvent((current) =>
          current?.id === event.id ? { ...event, attendees: current.attendees } : current,
        )
        setEvents((list) =>
          list.map((item) =>
            item.id === event.id ? { ...event, attendees: item.attendees } : item,
          ),
        )
        setDetailsLoaded({ key: detailsKey, result: 'ready' })
      })
      .catch(() => {
        if (!cancelled) setDetailsLoaded({ key: detailsKey, result: 'failed' })
      })
    return () => {
      cancelled = true
    }
  }, [selectedEventId, detailsKey])

  const openEventDetails = (event: Event) => {
    setSelectedEvent(event)
    setSelection('Event Details')
    setDetailsOpened((opened) => opened + 1)
  }

  const closeEventDetails = () => {
    setSelectedEvent(null)
    setSelection(eventsView)
  }

  const handleLogout = async () => {
    // The dashboard is for signed-in users only, so logging out leaves it.
    if (await logout()) navigate('/')
  }

  // Creating, changing and deleting go to the API. Each rejects when the server refuses, which
  // the form or the confirmation shows; nothing below the `await` runs in that case.

  /** Back to the list, loaded again: its events, order, pages and counters may all have changed. */
  const showSavedEvents = () => {
    setSelectedEvent(null)
    setSelection(eventsView)
    retryLoadingEvents()
  }

  const handleCreate = async (form: EventData) => {
    const created = toDashboardEvent(await createEvent(toEventInput(form)))
    // Straight to the new event's page: in the list it sits wherever its date puts it, which
    // can be pages away, and "I saved it, where is it?" should not need a search.
    const opened = detailsOpened + 1
    setSelectedEvent(created)
    // "Back to Events" from there leads to My Events, where the new event is easy to find.
    setEventsView('My Events')
    setStatusFilter('All')
    setCurrentPage(1)
    setSelection('Event Details')
    setDetailsOpened(opened)
    // The server just returned the event, so its page is shown at once instead of a skeleton.
    setDetailsLoaded({ key: `${created.id}|${opened}`, result: 'ready' })
    retryLoadingEvents()
    setShowSuccessModal(true)
  }

  const handleUpdate = async (form: EventData) => {
    if (!selectedEvent) return
    await updateEvent(selectedEvent.id, toEventInput(form, selectedEvent))
    showSavedEvents()
    setShowSuccessModal(true)
  }

  const handleDelete = async () => {
    if (!selectedEvent) return
    await deleteEvent(selectedEvent.id)
    showSavedEvents()
  }

  const handleCancel = () => {
    console.log('Event creation cancelled')
  }

  const handleInvitationResponse = (eventId: string, _response: InvitationResponse) => {
    // Create an attendee object using the current user's information.
    const attendee: Attendee = {
      id: String(user.id),
      userId: String(user.id),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      status: 'Accepted',
    }

    // Update the event's attendee array.
    setEvents((prevEvents) =>
      prevEvents.map((event) => {
        if (event.id !== eventId) return event

        const existingAttendees = event.attendees ?? []

        // Check whether this user is already an attendee.
        const alreadyAttending = existingAttendees.some(
          (existingAttendee) => existingAttendee.userId === String(user.id),
        )

        return {
          ...event,
          attendees: alreadyAttending
            ? existingAttendees.map((existingAttendee) =>
                existingAttendee.userId === String(user.id) ? attendee : existingAttendee,
              )
            : [...existingAttendees, attendee],
        }
      }),
    )

    // Remove the event from the user's invitations.
    setInvitationIds((prevIds) => prevIds.filter((id) => id !== eventId))
  }

  // Invite selected users to the selected event
  const handleInviteAttendees = (newAttendees: Attendee[]) => {
    if (!selectedEvent) return

    setEvents((prevEvents) =>
      prevEvents.map((event) => {
        if (event.id !== selectedEvent.id) return event

        const existingAttendees = event.attendees ?? []

        const uniqueNewAttendees = newAttendees.filter(
          (newAttendee) =>
            !existingAttendees.some(
              (existingAttendee) =>
                existingAttendee.id === newAttendee.id ||
                existingAttendee.email.toLowerCase() === newAttendee.email.toLowerCase(),
            ),
        )

        return {
          ...event,
          attendees: [...existingAttendees, ...uniqueNewAttendees],
        }
      }),
    )

    setSelectedEvent((prevEvent) => {
      if (!prevEvent) return prevEvent

      const existingAttendees = prevEvent.attendees ?? []

      const uniqueNewAttendees = newAttendees.filter(
        (newAttendee) =>
          !existingAttendees.some(
            (existingAttendee) =>
              existingAttendee.id === newAttendee.id ||
              existingAttendee.email.toLowerCase() === newAttendee.email.toLowerCase(),
          ),
      )

      return {
        ...prevEvent,
        attendees: [...existingAttendees, ...uniqueNewAttendees],
      }
    })
  }

  // Remove an attendee from the selected event
  const handleRemoveAttendee = (attendeeId: string) => {
    const eventId = selectedEvent?.id
    if (!eventId) return
    if (!selectedEvent) return

    setEvents((prevEvents) =>
      prevEvents.map((event) =>
        event.id === selectedEvent.id
          ? {
              ...event,
              attendees: (event.attendees ?? []).filter((attendee) => attendee.id !== attendeeId),
            }
          : event,
      ),
    )

    setSelectedEvent((prevEvent) =>
      prevEvent
        ? {
            ...prevEvent,
            attendees: (prevEvent.attendees ?? []).filter((attendee) => attendee.id !== attendeeId),
          }
        : prevEvent,
    )
  }

  // Toggle attendee check-in status
  const handleCheckInAttendee = (attendeeId: string) => {
    const eventId = selectedEvent?.id
    if (!eventId) return
    const updateAttendee = (attendee: Attendee): Attendee => {
      // Only accepted attendees can be checked in
      if (attendee.id !== attendeeId || attendee.status !== 'Accepted') {
        return attendee
      }

      // Toggle check-in status
      return {
        ...attendee,
        checkedInAt: attendee.checkedInAt ? null : new Date().toISOString(),
      }
    }

    // Update the main events array
    setEvents((previousEvents) =>
      previousEvents.map((event) =>
        event.id === selectedEvent?.id
          ? {
              ...event,
              attendees: event.attendees?.map(updateAttendee),
            }
          : event,
      ),
    )

    // Update the currently selected event
    setSelectedEvent((previousEvent) =>
      previousEvent
        ? {
            ...previousEvent,
            attendees: previousEvent.attendees?.map(updateAttendee),
          }
        : null,
    )
  }

  const invitedEvents = useMemo(() => {
    return events.filter((event) => invitationIds.includes(event.id))
  }, [events, invitationIds])

  // Where the events on screen sit in the whole list
  const startIndex = (currentPage - 1) * EVENTS_PER_PAGE

  // Pagination controls
  const goToPage = (page: number) => {
    setCurrentPage(Math.min(Math.max(page, 1), Math.max(totalPages, 1)))
  }

  // Until the first answer has arrived there is nothing to count: the cards show a placeholder
  // while loading and a dash if loading failed, never a misleading 0.
  const countsLoading = counts === null && eventsState === 'loading'

  return (
    <div className="flex min-h-screen bg-[#f5f6ff] text-slate-900">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        // Pinned to the screen at every size, so the account and Log out at the bottom stay in reach.
        className={`fixed inset-y-0 left-0 z-50 flex w-56 flex-col overflow-y-auto border-r border-indigo-100 bg-white px-4 py-6 transition-transform lg:sticky lg:h-screen lg:shrink-0 lg:self-start lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="mb-10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link to="/" className="flex items-center gap-2 text-xl font-bold">
              <img src="/logo.png" alt="" className="size-10 object-contain" />
              EventAI
            </Link>
          </div>

          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden"
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-2">
          <div
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:cursor-pointer ${
              selection === 'Dashboard'
                ? 'bg-indigo-100 font-semibold text-indigo-700'
                : 'font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700'
            }`}
            onClick={() => {
              setSelection('Dashboard')
              if (eventsView !== 'Dashboard') {
                setEventsView('Dashboard')
                setCurrentPage(1)
              }
            }}
          >
            <LayoutDashboard size={19} />
            Dashboard
          </div>

          <div
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:cursor-pointer ${
              selection === 'My Events'
                ? 'bg-indigo-100 font-semibold text-indigo-700'
                : 'font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700'
            }`}
            onClick={() => {
              setSelection('My Events')
              if (eventsView !== 'My Events') {
                setEventsView('My Events')
                // This page has no status cards to show or change a filter with, so it lists
                // everything from the first page.
                setStatusFilter('All')
                setCurrentPage(1)
              }
            }}
          >
            <Calendar size={19} />
            My Events
          </div>
          <div
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:cursor-pointer ${
              selection === 'My Invitations'
                ? 'bg-indigo-100 font-semibold text-indigo-700'
                : 'font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700'
            }`}
            onClick={() => {
              setSelection('My Invitations')
            }}
          >
            <Mail size={19} />
            My Invitations
          </div>
          <div
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:cursor-pointer ${
              selection === 'Attending'
                ? 'bg-indigo-100 font-semibold text-indigo-700'
                : 'font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700'
            }`}
            onClick={() => {
              setSelection('Attending')
            }}
          >
            <Users size={19} />
            Attending
          </div>

          <div
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:cursor-pointer ${
              selection === 'Create Event'
                ? 'bg-indigo-100 font-semibold text-indigo-700'
                : 'font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700'
            }`}
            onClick={() => {
              setSelection('Create Event')
            }}
          >
            <Plus size={19} />
            Create Event
          </div>

          <div
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:cursor-pointer ${
              selection === 'Analytics'
                ? 'bg-indigo-100 font-semibold text-indigo-700'
                : 'font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700'
            }`}
            onClick={() => {
              setEventsView('My Events')
              setStatusFilter('All')
              setCurrentPage(1)
              setSelection('Analytics')
            }}
          >
            <ChartNoAxesCombined size={19} />
            Analytics
          </div>

          <div
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:cursor-pointer ${
              selection === 'Settings'
                ? 'bg-indigo-100 font-semibold text-indigo-700'
                : 'font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700'
            }`}
            onClick={() => {
              setSelection('Settings')
            }}
          >
            <Settings size={19} />
            Settings
          </div>
        </div>

        {/* Signed-in user */}
        <div className="flex items-center gap-3 border-t border-indigo-100 pt-5">
          <Avatar className="size-10">
            {account.avatarUrl && <AvatarImage src={account.avatarUrl} alt="" />}
            <AvatarFallback className="bg-amber-100 text-sm font-bold text-amber-800">
              {(account.firstName.slice(0, 1) + account.lastName.slice(0, 1)).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{fullName}</p>
            <p className="truncate text-xs text-slate-500" title={account.email}>
              {account.email}
            </p>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            aria-label="Log out"
            title="Log out"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-indigo-50 hover:text-indigo-700"
          >
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      {/* Main dashboard */}
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        {/* Header / Hero banner */}
        <DashboardBanner subtitle="Manage your events and stay organized">
          <button
            onClick={() => setSidebarOpen(true)}
            className="mb-4 rounded-lg bg-white/20 p-2 lg:hidden"
            aria-label="Open navigation"
          >
            <Menu size={20} />
          </button>
        </DashboardBanner>

        {/* "Dashboard" and "My Events" both list the user's events; only the first has the
            status cards above the list. */}
        {selection === 'Dashboard' ? (
          <div>
            {/* Statistics */}
            {selection === 'Dashboard' && (
              <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard
                  title="Total Events"
                  value={counts?.all}
                  loading={countsLoading}
                  icon={<CalendarDays size={23} />}
                  color="bg-purple-100"
                  iconColor="text-purple-700"
                  onClick={() => {
                    setStatusFilter('All')
                    setCurrentPage(1)
                  }}
                  isActive={statusFilter === 'All'}
                />

                <StatCard
                  title="Upcoming"
                  value={counts?.upcoming}
                  loading={countsLoading}
                  icon={<CheckCircle2 size={23} />}
                  color="bg-green-100"
                  iconColor="text-green-600"
                  onClick={() => {
                    setStatusFilter('Upcoming')
                    setCurrentPage(1)
                  }}
                  isActive={statusFilter === 'Upcoming'}
                />

                <StatCard
                  title="Ongoing"
                  value={counts?.ongoing}
                  loading={countsLoading}
                  icon={<PlayCircle size={23} />}
                  color="bg-blue-100"
                  iconColor="text-blue-600"
                  onClick={() => {
                    setStatusFilter('Ongoing')
                    setCurrentPage(1)
                  }}
                  isActive={statusFilter === 'Ongoing'}
                />

                <StatCard
                  title="Completed"
                  value={counts?.past}
                  loading={countsLoading}
                  icon={<CheckCircle2 size={23} />}
                  color="bg-slate-200"
                  iconColor="text-slate-600"
                  onClick={() => {
                    setStatusFilter('Past')
                    setCurrentPage(1)
                  }}
                  isActive={statusFilter === 'Past'}
                />
              </section>
            )}

            {/* Upcoming events heading */}
            <section>
              <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {statusFilter === 'All' && 'All Events'}
                    {statusFilter === 'Upcoming' && 'Upcoming Events'}
                    {statusFilter === 'Ongoing' && 'Ongoing Events'}
                    {statusFilter === 'Past' && 'Completed Events'}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {/* Search */}
                  <div className="w-[300px] flex items-center gap-2 rounded-lg border border-indigo-100 bg-white px-3 py-2 shadow-sm">
                    <Search size={16} className="text-slate-400" />

                    <input
                      type="text"
                      placeholder="Search events..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-slate-400 sm:w-36"
                    />
                  </div>
                </div>
              </div>

              {/* Event cards */}
              {eventsState === 'loading' ? (
                <div
                  role="status"
                  aria-label="Loading your events"
                  className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
                >
                  {Array.from({ length: 6 }, (_, index) => (
                    <EventCardSkeleton key={index} />
                  ))}
                </div>
              ) : eventsState === 'error' ? (
                <div
                  role="alert"
                  className="rounded-xl border border-dashed border-red-200 bg-white p-10 text-center"
                >
                  <h3 className="font-semibold text-slate-700">Could not load your events</h3>

                  <p className="mt-1 text-sm text-slate-500">
                    Check that the server is running, then try again.
                  </p>

                  <button
                    type="button"
                    onClick={retryLoadingEvents}
                    className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
                  >
                    Try again
                  </button>
                </div>
              ) : events.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {events.map((event) => (
                    <div
                      key={event.id}
                      onClick={() => openEventDetails(event)}
                      className="cursor-pointer transition duration-200 hover:-translate-y-1"
                    >
                      <EventCard event={event} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-indigo-200 bg-white p-10 text-center">
                  <CalendarDays size={36} className="mx-auto mb-3 text-slate-300" />

                  <h3 className="font-semibold text-slate-700">
                    {unfiltered ? 'No events yet' : 'No events found'}
                  </h3>

                  <p className="mt-1 text-sm text-slate-500">
                    {unfiltered
                      ? 'Events you create will show up here.'
                      : 'Try another search term or filter.'}
                  </p>
                </div>
              )}

              {/* Stays in place while another page of the same list is loading. */}
              {totals && totals.total > 0 && eventsState !== 'error' && (
                <>
                  {/* Pagination */}
                  <div className="mt-8 flex flex-col items-center gap-4 border-t border-indigo-100 pt-6">
                    {/* Results information */}
                    <p className="text-sm text-slate-500">
                      Showing{' '}
                      <span className="font-semibold text-slate-800">
                        {startIndex + 1}-{Math.min(startIndex + EVENTS_PER_PAGE, totals.total)}
                      </span>{' '}
                      of <span className="font-semibold text-slate-800">{totals.total}</span> events
                    </p>

                    {/* Centered pagination buttons */}
                    {totalPages > 1 && (
                      <div className="flex items-center justify-center gap-2">
                        {/* Previous */}
                        <button
                          onClick={() => goToPage(currentPage - 1)}
                          disabled={currentPage === 1}
                          className="rounded-lg border border-indigo-100 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Previous
                        </button>

                        {/* Page numbers */}
                        {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
                          <button
                            key={page}
                            onClick={() => goToPage(page)}
                            className={`h-9 w-9 rounded-lg text-sm font-semibold transition ${
                              currentPage === page
                                ? 'bg-indigo-600 text-white shadow-md'
                                : 'border border-indigo-100 bg-white text-slate-600 hover:bg-indigo-50'
                            }`}
                          >
                            {page}
                          </button>
                        ))}

                        {/* Next */}
                        <button
                          onClick={() => goToPage(currentPage + 1)}
                          disabled={currentPage === totalPages}
                          className="rounded-lg border border-indigo-100 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        ) : null}
        {/* My Events */}
        {selection === 'My Events' && (
          <MyEvents
            events={events}
            currentUser={account}
            loading={eventsState === 'loading'}
            error={eventsState === 'error'}
            onRetry={retryLoadingEvents}
            onViewEvent={openEventDetails}
            currentPage={currentPage}
            totalPages={totalPages}
            total={totals?.total ?? 0}
            onPageChange={goToPage}
            search={search}
            onSearchChange={(value) => {
              setSearch(value)
              setCurrentPage(1)
            }}
          />
        )}
        {/* Analytics */}
        {selection === 'Analytics' && (
          <EventAnalytics
            events={analyticsEvents}
            loading={analyticsLoading}
            error={analyticsError}
            onRetry={() => setAnalyticsRetry((prev) => prev + 1)}
          />
        )}
        {/* My Invitations */}
        {selection === 'My Invitations' && (
          <MyInvitations
            events={invitedEvents}
            userId={user.id}
            onResponseChange={handleInvitationResponse}
            onViewEvent={openEventDetails}
          />
        )}

        {/* Event Details */}
        {selection === 'Event Details' && selectedEvent && detailsState === 'loading' && (
          <EventDetailsSkeleton onBack={closeEventDetails} />
        )}
        {selection === 'Event Details' && selectedEvent && detailsState === 'missing' && (
          <div
            role="alert"
            className="mx-auto w-full max-w-5xl rounded-2xl border border-dashed border-red-200 bg-white p-10 text-center"
          >
            <h2 className="font-semibold text-slate-700">This event no longer exists</h2>

            <p className="mt-1 text-sm text-slate-500">It may have been deleted.</p>

            <button
              type="button"
              onClick={() => {
                closeEventDetails()
                // The list still shows the event, so it is loaded again.
                retryLoadingEvents()
              }}
              className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              Back to Events
            </button>
          </div>
        )}
        {selection === 'Event Details' && selectedEvent && detailsState === 'failed' && (
          <div
            role="alert"
            className="mx-auto w-full max-w-5xl rounded-2xl border border-dashed border-red-200 bg-white p-10 text-center"
          >
            <h2 className="font-semibold text-slate-700">Could not load this event</h2>

            <p className="mt-1 text-sm text-slate-500">
              Check that the server is running, then try again.
            </p>

            <div className="mt-4 flex justify-center gap-3">
              <button
                type="button"
                onClick={closeEventDetails}
                className="rounded-lg border border-indigo-100 bg-white px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-indigo-50"
              >
                Back to Events
              </button>

              <button
                type="button"
                onClick={() => setDetailsOpened((opened) => opened + 1)}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
              >
                Try again
              </button>
            </div>
          </div>
        )}
        {selection === 'Event Details' && selectedEvent && detailsState === 'ready' && (
          <EventDetails
            event={{
              ...selectedEvent,
              id: String(selectedEvent.id),
              description: selectedEvent.description || '',
              eventType: selectedEvent.eventType || 'Other',
              maxGuests: selectedEvent.maxGuests ?? undefined,
              admissionPrice: selectedEvent.admissionPrice ?? 0,
            }}
            currentUser={account}
            isHost={selectedEvent.hostId === account.id}
            onEdit={() => setSelection('Edit Event')}
            onBack={closeEventDetails}
            onDelete={handleDelete}
            availableUsers={availableUsers}
            onInviteAttendees={handleInviteAttendees}
            onRemoveAttendee={handleRemoveAttendee}
            onCheckInAttendee={handleCheckInAttendee}
          />
        )}

        {/* Edit Event */}
        {selection === 'Edit Event' && selectedEvent && (
          <CreateEvent
            key={selectedEvent.id}
            initialEvent={toEventForm(selectedEvent)}
            onSave={handleUpdate}
            onCancel={() => setSelection('Event Details')}
          />
        )}

        {/* Create Event */}
        {selection === 'Create Event' && (
          <CreateEvent draft={draft ?? undefined} onSave={handleCreate} onCancel={handleCancel} />
        )}
      </main>
      {/* Event Saved Success Modal */}
      {showSuccessModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="success-modal-title"
            className="relative w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl"
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setShowSuccessModal(false)}
              aria-label="Close success modal"
              className="absolute right-4 top-4 rounded-full p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X size={20} />
            </button>

            {/* Success Icon */}
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
              <CheckCircle2 size={36} className="text-green-600" />
            </div>

            {/* Modal Content */}
            <h2 id="success-modal-title" className="text-xl font-bold text-slate-900">
              Event Saved Successfully!
            </h2>

            <p className="mt-3 text-sm leading-relaxed text-slate-500">
              Your event has been saved successfully. You can now view and manage it from your
              dashboard.
            </p>

            {/* Action Button */}
            <button
              type="button"
              onClick={() => setShowSuccessModal(false)}
              className="mt-7 w-full rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Continue
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
