import { CalendarDays, MapPin, DollarSign, Lock, UserGroup } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

type EventStatus = 'Upcoming' | 'Ongoing' | 'Past'

interface Event {
  id: string
  title: string
  admissionPrice: number | null
  maxGuests: number | null
  date: string
  time: string
  location: string
  status: EventStatus
  image: string
  /** Left out for an event that is not from the API; only `false` marks it private. */
  isPublic?: boolean
}

interface EventCardProps {
  event: Event
  /** Whether the signed-in user hosts the event, which decides who the Private badge says can see it. */
  hostedByYou?: boolean
}

const statusStyles: Record<EventStatus, string> = {
  Upcoming: 'bg-green-100 text-green-700',
  Ongoing: 'bg-blue-100 text-blue-700',
  Past: 'bg-purple-100 text-purple-700',
}

export default function EventCard({ event, hostedByYou = true }: EventCardProps) {
  return (
    <div className="group overflow-hidden rounded-xl border border-indigo-100 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg">
      <div className="relative h-32 overflow-hidden">
        <img
          src={event.image}
          alt={event.title}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />

        {/* A private event is by invitation only: listed for its host and its guests alone. */}
        {event.isPublic === false && (
          <Tooltip>
            <TooltipTrigger asChild>
              {/* Focusable, so that the tooltip also opens from the keyboard. */}
              <span
                tabIndex={0}
                className="absolute left-3 top-3 inline-flex cursor-default items-center gap-1 rounded-full bg-slate-900/75 px-3 py-1 text-xs font-semibold text-white"
              >
                <Lock size={12} aria-hidden="true" />
                Private
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {hostedByYou
                ? 'This event is only visible to you'
                : 'Only the invited guests can see this event'}
            </TooltipContent>
          </Tooltip>
        )}

        <span
          className={`absolute right-3 top-3 rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[event.status]}`}
        >
          {event.status}
        </span>
      </div>

      <div className="p-3">
        <h3 className="truncate font-bold text-slate-900">{event.title}</h3>
        <div className="flex justify-between">
          <div>
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
              <CalendarDays size={14} className="shrink-0 text-indigo-600" />
              <span>{event.date}</span>
              <span>•</span>
              <span>{event.time}</span>
            </div>

            <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
              <MapPin size={14} className="shrink-0 text-indigo-600" />
              <span className="truncate">{event.location}</span>
            </div>
          </div>

          <div>
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
              <DollarSign size={14} className="shrink-0 text-indigo-600" />
              {!event.admissionPrice ? (
                <span className="truncate">Admission Price: Free</span>
              ) : (
                <span className="truncate">Admission Price: ${event.admissionPrice}</span>
              )}
            </div>
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
              <UserGroup size={14} className="shrink-0 text-indigo-600" />
              <span className="truncate">Capacity: {event.maxGuests ?? 'No limit'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** A placeholder with the shape of an `EventCard`, shown while the events are loading. */
export function EventCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border border-indigo-100 bg-white shadow-sm">
      <Skeleton className="h-32 rounded-none" />

      <div className="p-3">
        <Skeleton className="h-5 w-3/5" />
        <div className="flex justify-between gap-4">
          <div className="flex-1">
            <Skeleton className="mt-3 h-3 w-4/5" />
            <Skeleton className="mt-3 h-3 w-3/5" />
          </div>

          <div className="flex-1">
            <Skeleton className="mt-3 h-3 w-full" />
            <Skeleton className="mt-3 h-3 w-2/3" />
          </div>
        </div>
      </div>
    </div>
  )
}
