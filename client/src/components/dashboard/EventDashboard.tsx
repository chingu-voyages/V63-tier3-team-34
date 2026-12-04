import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  CalendarDays,
  LayoutDashboard,
  Calendar,
  ChartNoAxesCombined,
  CircleDollarSign,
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
import EventCard from './EventCard'
import { exampleEvents } from './exampleEvents'
import { exampleUsers } from './exampleUsers'
import CreateEvent from './CreateEvent'
import type { EventData } from './CreateEvent'
import type { InvitedGuest } from './CreateEvent'
import type { Attendee } from '../../types/event'
import EventDetails from './EventDetails'
import MyInvitations from './Invitations'
import type { Event, InvitationResponse } from '../../types/event'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { useAuth, type User } from '@/lib/auth'

type EventFilter = 'All' | 'Upcoming' | 'Ongoing' | 'Past'

/** Hosts only: App.tsx wraps this page in `<RequireAuth>`, which passes in the signed-in user. */
export default function EventsDashboard({ account }: { account: User }) {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [events, setEvents] = useState<Event[]>(exampleEvents)

  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null)
  const [search, setSearch] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [statusFilter, setStatusFilter] = useState<EventFilter>('All')
  const [selection, setSelection] = useState('Dashboard')
  const [currentPage, setCurrentPage] = useState(1)
  const [showSuccessModal, setShowSuccessModal] = useState(false)
  const [invitationIds, setInvitationIds] = useState<number[]>([2, 8, 10, 14, 18, 20])

  const availableUsers: InvitedGuest[] = exampleUsers

  const EVENTS_PER_PAGE = 12

  // The events below are still example data whose attendees have numeric ids, so the signed-in
  // account answers invitations under a stand-in id until events come from the API.
  const user = {
    id: 428,
    firstName: account.firstName,
    lastName: account.lastName,
    email: account.email,
  }
  const fullName = `${account.firstName} ${account.lastName}`.trim()

  const handleLogout = async () => {
    // The dashboard is for signed-in users only, so logging out leaves it.
    if (await logout()) navigate('/')
  }

  const handleSave = (updatedEvent: EventData) => {
    setEvents((prevEvents) =>
      prevEvents.map((event) =>
        String(event.id) === String(updatedEvent.id)
          ? {
              ...event,
              ...updatedEvent,
              id: event.id,
            }
          : event,
      ),
    )

    setSelectedEvent(null)
    setSelection('Dashboard')

    setShowSuccessModal(true)
  }

  const handleCancel = () => {
    console.log('Event creation cancelled')
  }

  const handleInvitationResponse = (eventId: number, response: InvitationResponse) => {
    // Create an attendee object using the current user's information.
    const attendee = {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      status: response,
    }

    // Update the event's attendee array.
    setEvents((prevEvents) =>
      prevEvents.map((event) => {
        if (event.id !== eventId) return event

        const existingAttendees = event.attendees ?? []

        // Check whether this user is already an attendee.
        const alreadyAttending = existingAttendees.some(
          (existingAttendee) => existingAttendee.id === user.id,
        )

        return {
          ...event,
          attendees: alreadyAttending
            ? existingAttendees.map((existingAttendee) =>
                existingAttendee.id === user.id ? attendee : existingAttendee,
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
  const handleRemoveAttendee = (attendeeId: number) => {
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
  const handleCheckInAttendee = (attendeeId: number) => {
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

  const filteredEvents = useMemo(() => {
    return events.filter((event) => {
      const matchesSearch = event.title.toLowerCase().includes(search.toLowerCase())

      const matchesStatus = statusFilter === 'All' || event.status === statusFilter

      return matchesSearch && matchesStatus
    })
  }, [events, search, statusFilter])

  const invitedEvents = useMemo(() => {
    return events.filter((event) => invitationIds.includes(event.id))
  }, [events, invitationIds])

  // Calculate pagination
  const totalPages = Math.ceil(filteredEvents.length / EVENTS_PER_PAGE)

  // Get events for current page
  const startIndex = (currentPage - 1) * EVENTS_PER_PAGE

  const currentEvents = filteredEvents.slice(startIndex, startIndex + EVENTS_PER_PAGE)

  // Pagination controls
  const goToPage = (page: number) => {
    setCurrentPage(Math.min(Math.max(page, 1), totalPages))
  }

  const upcomingCount = events.filter((event) => event.status === 'Upcoming').length

  const ongoingCount = events.filter((event) => event.status === 'Ongoing').length

  const pastCount = events.filter((event) => event.status === 'Past').length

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
              setSelection('Analytics')
            }}
          >
            <ChartNoAxesCombined size={19} />
            Analytics
          </div>

          <div
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:cursor-pointer ${
              selection === 'Financial'
                ? 'bg-indigo-100 font-semibold text-indigo-700'
                : 'font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700'
            }`}
            onClick={() => {
              setSelection('Financial')
            }}
          >
            <CircleDollarSign size={19} />
            Financial
          </div>

          <div
            className={`flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:cursor-pointer ${
              selection === 'Groups'
                ? 'bg-indigo-100 font-semibold text-indigo-700'
                : 'font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700'
            }`}
            onClick={() => {
              setSelection('Groups')
            }}
          >
            <Users size={19} />
            Groups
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
        <section className="relative mb-6 flex min-h-48 flex-col justify-center overflow-hidden rounded-2xl bg-slate-900 p-6 text-white shadow-lg sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <img
            src="https://images.unsplash.com/photo-1511795409834-ef04bbd61622?w=1600"
            alt=""
            className="absolute inset-0 h-full w-full object-cover opacity-50"
          />

          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-indigo-950/60 to-transparent" />

          <div className="relative z-10">
            <button
              onClick={() => setSidebarOpen(true)}
              className="mb-4 rounded-lg bg-white/20 p-2 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>

            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Events Dashboard</h1>

            <p className="mt-2 text-sm text-indigo-100 sm:text-base">
              Manage your events and stay organized
            </p>
          </div>

          {/* {selection !== 'Create Event' ? (
            <div
              className="relative z-10 mt-6 inline-flex items-center justify-center gap-2 self-start rounded-lg bg-white px-5 py-3 text-sm font-bold text-indigo-700 shadow-md transition hover:bg-indigo-50 sm:mt-0"
              onClick={() => {
                setSelection('Create Event')
              }}
            >
              <Plus size={18} />
              Create Event
            </div>
          ) : null} */}
        </section>

        {selection === 'Dashboard' ? (
          <div>
            {/* Statistics */}
            <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                title="Total Events"
                value={events.length}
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
                value={upcomingCount}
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
                value={ongoingCount}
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
                value={pastCount}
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

            {/* Upcoming events heading */}
            <section>
              <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-xl font-extrabold tracking-tight">
                    {statusFilter === 'All'
                      ? 'All Events'
                      : statusFilter === 'Past'
                        ? 'Completed Events'
                        : `${statusFilter} Events`}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Keep track of what's happening next.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Search */}
                  <div className="w-[300px] flex items-center gap-2 rounded-lg border border-indigo-100 bg-white px-3 py-2 shadow-sm">
                    <Search size={16} className="text-slate-400" />

                    <input
                      type="text"
                      placeholder="Search events..."
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value)
                        setCurrentPage(1)
                      }}
                      className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-slate-400 sm:w-36"
                    />
                  </div>
                </div>
              </div>

              {/* Event cards */}
              {currentEvents.length > 0 ? (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {currentEvents.map((event) => (
                      <div
                        key={event.id}
                        onClick={() => {
                          setSelectedEvent(event)
                          setSelection('Event Details')
                        }}
                        className="cursor-pointer transition duration-200 hover:-translate-y-1"
                      >
                        <EventCard event={event} />
                      </div>
                    ))}
                  </div>

                  {/* Pagination */}
                  <div className="mt-8 flex flex-col items-center gap-4 border-t border-indigo-100 pt-6">
                    {/* Results information */}
                    <p className="text-sm text-slate-500">
                      Showing{' '}
                      <span className="font-semibold text-slate-800">
                        {startIndex + 1}-
                        {Math.min(startIndex + EVENTS_PER_PAGE, filteredEvents.length)}
                      </span>{' '}
                      of{' '}
                      <span className="font-semibold text-slate-800">{filteredEvents.length}</span>{' '}
                      events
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
              ) : (
                <div className="rounded-xl border border-dashed border-indigo-200 bg-white p-10 text-center">
                  <CalendarDays size={36} className="mx-auto mb-3 text-slate-300" />

                  <h3 className="font-semibold text-slate-700">No events found</h3>

                  <p className="mt-1 text-sm text-slate-500">Try another search term.</p>
                </div>
              )}
            </section>
          </div>
        ) : null}
        {/* My Invitations */}
        {selection === 'My Invitations' && (
          <MyInvitations
            events={invitedEvents}
            userId={user.id}
            onResponseChange={handleInvitationResponse}
            onViewEvent={(event) => {
              setSelectedEvent(event)
              setSelection('Event Details')
            }}
          />
        )}
        {/* Event Details */}
        {selection === 'Event Details' && selectedEvent && (
          <EventDetails
            event={{
              ...selectedEvent,
              id: String(selectedEvent.id),
              description: selectedEvent.description || '',
              eventType: selectedEvent.eventType || 'Other',
            }}
            onEdit={() => setSelection('Edit Event')}
            onBack={() => {
              setSelectedEvent(null)
              setSelection('Dashboard')
            }}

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
            initialEvent={{
              ...selectedEvent,
              id: String(selectedEvent.id),
              description: selectedEvent.description || '',
              eventType: selectedEvent.eventType || 'Other',
            }}
            onSave={handleSave}
            onCancel={() => setSelection('Event Details')}
          />
        )}

        {/* Create Event */}
        {selection === 'Create Event' && (
          <CreateEvent onSave={handleSave} onCancel={handleCancel} />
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
