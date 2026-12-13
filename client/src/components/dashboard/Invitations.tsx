import { useEffect, useState } from 'react'
import { CalendarDays, CircleDollarSign, Mail, Users } from 'lucide-react'
import type { Event, InvitationResponse } from '../../types/event'

interface MyInvitationsProps {
  events: Event[]
  userId: number
  onResponseChange: (eventId: string, response: InvitationResponse) => void
  onViewEvent: (event: Event) => void
}

export default function MyInvitations({
  events,
  userId,
  onResponseChange,
  onViewEvent,
}: MyInvitationsProps) {
  const [currentPage, setCurrentPage] = useState(1)

  const INVITATIONS_PER_PAGE = 6

  // Pagination
  const totalPages = Math.ceil(events.length / INVITATIONS_PER_PAGE)
  const startIndex = (currentPage - 1) * INVITATIONS_PER_PAGE
  const currentInvitations = events.slice(startIndex, startIndex + INVITATIONS_PER_PAGE)
  const goToPage = (page: number) => {
    setCurrentPage(Math.min(Math.max(page, 1), totalPages))
  }
  useEffect(() => {
    setCurrentPage(1)
  }, [events.length])
  return (
    <section>
      {/* Section heading */}
      <div className="mb-6">
        <h2 className="text-2xl font-extrabold tracking-tight">My Invitations</h2>

        <p className="mt-1 text-sm text-slate-500">
          View and manage events you've been invited to.
        </p>
      </div>

      {/* Invitation count */}
      <div className="mb-6 flex items-center gap-3 rounded-xl border border-indigo-100 bg-white p-4 shadow-sm">
        <div className="rounded-lg bg-indigo-100 p-3">
          <Mail className="text-indigo-700" size={22} />
        </div>

        <div>
          <p className="text-sm font-semibold text-slate-800">{events.length} Invitations</p>

          <p className="text-xs text-slate-500">Events you've been invited to attend</p>
        </div>
      </div>

      {/* Invitation cards */}
      {events.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {currentInvitations.map((event) => {
              const response: InvitationResponse =
                event.attendees?.find((attendee) => attendee.userId === String(userId))?.status ??
                'Pending'

              return (
                <div
                  key={event.id}
                  className="overflow-hidden rounded-xl border border-indigo-100 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-md"
                >
                  {/* Event image */}
                  <div className="relative h-44">
                    <img
                      src={event.image}
                      alt={event.title}
                      className="h-full w-full object-cover"
                    />

                    <span className="absolute right-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700 shadow">
                      {event.status}
                    </span>
                  </div>

                  {/* Event information */}
                  <div className="p-5">
                    <h3 className="text-lg font-bold text-slate-900">{event.title}</h3>

                    <div className="mt-3 space-y-2 text-sm text-slate-500">
                      <p className="flex items-center gap-2">
                        <CalendarDays size={16} />
                        {event.date} at {event.time}
                      </p>

                      <p className="flex items-center gap-2">
                        <Users size={16} />
                        {event.location}
                      </p>

                      <p className="flex items-center gap-2">
                        <CircleDollarSign size={16} />
                        {!event.admissionPrice ? 'Free Admission' : `$${event.admissionPrice}`}
                      </p>
                    </div>

                    {/* Invitation response */}
                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <div className="mb-4 flex items-center justify-between">
                        <span className="text-sm font-medium text-slate-600">Your Response</span>

                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            response === 'Accepted'
                              ? 'bg-green-100 text-green-700'
                              : response === 'Declined'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {response}
                        </span>
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() => onResponseChange(event.id, 'Accepted')}
                          className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                            response === 'Accepted'
                              ? 'bg-green-700 text-white'
                              : 'bg-green-50 text-green-700 hover:bg-green-100'
                          }`}
                        >
                          Accept
                        </button>

                        <button
                          onClick={() => onResponseChange(event.id, 'Declined')}
                          className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                            response === 'Declined'
                              ? 'bg-red-700 text-white'
                              : 'bg-red-50 text-red-700 hover:bg-red-100'
                          }`}
                        >
                          Decline
                        </button>
                      </div>

                      {/* View event details */}
                      <button
                        onClick={() => onViewEvent(event)}
                        className="mt-3 w-full rounded-lg border border-indigo-100 px-3 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-50"
                      >
                        View Event Details
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
          {/* Pagination */}
          <div className="mt-8 flex flex-col items-center gap-4 border-t border-indigo-100 pt-6">
            {/* Displayed Invitation Numbers */}
            <p className="text-sm text-slate-500">
              Showing{' '}
              <span className="font-semibold text-slate-800">
                {startIndex + 1}-{Math.min(startIndex + INVITATIONS_PER_PAGE, events.length)}
              </span>{' '}
              of <span className="font-semibold text-slate-800">{events.length}</span> invitations
            </p>

            {/* Pagination Buttons */}
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => goToPage(currentPage - 1)}
                  disabled={currentPage === 1}
                  className="rounded-lg border border-indigo-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>

                {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => goToPage(page)}
                    className={`h-9 w-9 rounded-lg text-sm font-semibold transition ${
                      currentPage === page
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'border border-indigo-200 bg-white text-slate-600 hover:bg-indigo-50'
                    }`}
                  >
                    {page}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => goToPage(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  className="rounded-lg border border-indigo-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-indigo-200 bg-white p-10 text-center">
          <Mail size={36} className="mx-auto mb-3 text-slate-300" />

          <h3 className="font-semibold text-slate-700">No invitations yet</h3>

          <p className="mt-1 text-sm text-slate-500">
            When someone invites you to an event, it will appear here.
          </p>
        </div>
      )}
    </section>
  )
}
