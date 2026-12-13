import { CalendarDays, Search } from 'lucide-react'
import EventCard, { EventCardSkeleton } from './EventCard'
import type { Event } from '../../types/event'
import type { User } from '@/lib/auth'

interface MyEventsProps {
  events: Event[]
  currentUser: User
  loading: boolean
  error: boolean
  onRetry: () => void
  onViewEvent: (event: Event) => void
  currentPage: number
  totalPages: number
  total: number
  onPageChange: (page: number) => void
  search: string
  onSearchChange: (value: string) => void
}

export default function MyEvents({
  events,
  currentUser,
  loading,
  error,
  onRetry,
  onViewEvent,
  currentPage,
  totalPages,
  total,
  onPageChange,
  search,
  onSearchChange,
}: MyEventsProps) {
  // Only display events hosted by the signed-in user.
  const myEvents = events.filter((event) => event.hostId === currentUser.id)

  return (
    <section>
      {/* Header and Search */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight">My Events</h2>
          <p className="mt-1 text-sm text-slate-500">
            Manage the events you've created and organized.
          </p>

          {/* Search Bar */}
          <div className="flex w-full items-center gap-2 rounded-lg border border-indigo-100 bg-white px-3 py-2 shadow-sm sm:w-[300px] mt-8">
            <Search size={16} className="shrink-0 text-slate-400" />

            <input
              type="text"
              placeholder="Search events..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-slate-400"
            />
          </div>
        </div>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <EventCardSkeleton key={index} />
          ))}
        </div>
      ) : error ? (
        /* Error State */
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
            onClick={onRetry}
            className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            Try Again
          </button>
        </div>
      ) : myEvents.length > 0 ? (
        /* Event Cards */
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {myEvents.map((event) => (
            <div
              key={event.id}
              onClick={() => onViewEvent(event)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onViewEvent(event)
                }
              }}
              role="button"
              tabIndex={0}
              className="cursor-pointer transition duration-200 hover:-translate-y-1"
            >
              <EventCard event={event} />
            </div>
          ))}
        </div>
      ) : (
        /* Empty State */

        <div className="rounded-xl border border-dashed border-indigo-200 bg-white p-10 text-center">
          <CalendarDays size={36} className="mx-auto mb-3 text-slate-300" />

          <h3 className="font-semibold text-slate-700">
            {search.trim() ? 'No events found' : 'No events yet'}
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            {search.trim() ? 'Try another search term.' : 'Events you create will show up here.'}
          </p>
        </div>
      )}
      {/* Pagination */}
      {total > 0 && (
        <div className="mt-8 flex flex-col items-center gap-4 border-t border-indigo-100 pt-6">
          <p className="text-sm text-slate-500">
            Showing{' '}
            <span className="font-semibold text-slate-800">
              {(currentPage - 1) * 12 + 1}-{Math.min(currentPage * 12, total)}
            </span>{' '}
            of <span className="font-semibold text-slate-800">{total}</span> events
          </p>

          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => onPageChange(currentPage - 1)}
                disabled={currentPage === 1}
                className="rounded-lg border border-indigo-100 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-indigo-50 disabled:opacity-40"
              >
                Previous
              </button>

              {Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => onPageChange(page)}
                  className={`h-9 w-9 rounded-lg text-sm font-semibold ${
                    currentPage === page
                      ? 'bg-indigo-600 text-white'
                      : 'border border-indigo-100 bg-white text-slate-600 hover:bg-indigo-50'
                  }`}
                >
                  {page}
                </button>
              ))}

              <button
                onClick={() => onPageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
                className="rounded-lg border border-indigo-100 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:bg-indigo-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
