import { useEffect, useState } from 'react'

import {
  CalendarDays,
  Clock,
  MapPin,
  Users,
  DollarSign,
  ArrowLeft,
  Edit,
  Image as ImageIcon,
  CheckCircle2,
  XCircle,
  UserPlus,
  Search,
  Trash2,
  ClipboardList,
  X,
} from 'lucide-react'

import type { Attendee, Registration, ReferralSource } from '../../types/event'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import {
  ApiError,
  createRegistration,
  fetchMyRegistration,
  fetchEventRegistrations,
  updateRegistration,
} from '@/lib/events'
import type { User } from '@/lib/auth'
import type { EventData, InvitedGuest } from './CreateEvent'
import EventMetrics from './EventMetrics'

interface EventDetailsProps {
  event: EventData & {
    status?: string
    maxGuests?: number
    admissionPrice?: number
    attendees?: Attendee[]
    rsvpEnabled?: boolean
    hostId?: string | null
  }
  onEdit: () => void
  onBack: () => void
  /**
   * Deletes the event; the button is left out when this is. A rejected promise keeps the
   * confirmation open and shows why (the messages of an `ApiError`).
   */
  onDelete?: () => Promise<void>
  availableUsers?: InvitedGuest[]
  onInviteAttendees?: (attendees: Attendee[]) => void
  onRemoveAttendee?: (attendeeId: string) => void
  onCheckInAttendee: (attendeeId: string) => void
  currentUser: User
  isHost: boolean
}

// interface Event {
//   id: number
//   title: string
//   admissionPrice: number
//   maxGuests: number
//   date: string
//   time: string
//   location: string
//   status: EventStatus
//   image: string
//   attendees?: Attendee[]
// }

export default function EventDetails({
  event,
  onEdit,
  onBack,
  onDelete,
  availableUsers = [],
  onInviteAttendees,
  onRemoveAttendee,
  onCheckInAttendee,
  currentUser,
  isHost,
}: EventDetailsProps) {
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedUsers, setSelectedUsers] = useState<number[]>([])
  const [selectedAttendeeStatus, setSelectedAttendeeStatus] = useState<
    'All' | 'Accepted' | 'Pending' | 'Declined'
  >('All')
  const [attendeeSearch, setAttendeeSearch] = useState('')
  // Registration modal
  const [isRegistrationOpen, setIsRegistrationOpen] = useState(false)
  const [referralSource, setReferralSource] = useState<ReferralSource | ''>('')
  const [referralOther, setReferralOther] = useState('')

  // Registration data
  const [myRegistration, setMyRegistration] = useState<Registration | null>(null)
  const [registrations, setRegistrations] = useState<Registration[]>([])

  // Loading and error handling
  const [registrationLoading, setRegistrationLoading] = useState(false)
  const [registrationSubmitting, setRegistrationSubmitting] = useState(false)
  const [registrationError, setRegistrationError] = useState('')

  // Handle oragnaizer options
  const [activeTab, setActiveTab] = useState('registrations')

  const attendees = event.attendees ?? []

  const acceptedAttendees = attendees.filter((attendee) => attendee.status === 'Accepted')

  const checkedInAttendees = acceptedAttendees.filter((attendee) => attendee.checkedInAt)

  const checkedInCount = checkedInAttendees.length
  const acceptedCount = acceptedAttendees.length

  const checkInPercentage =
    acceptedCount > 0 ? Math.round((checkedInCount / acceptedCount) * 100) : 0

  // Filter attendees by selected status and search term
  const filteredAttendees = attendees.filter((attendee) => {
    const matchesStatus =
      selectedAttendeeStatus === 'All' || attendee.status === selectedAttendeeStatus

    const search = attendeeSearch.toLowerCase()

    const matchesSearch =
      `${attendee.firstName} ${attendee.lastName}`.toLowerCase().includes(search) ||
      attendee.email.toLowerCase().includes(search)

    return matchesStatus && matchesSearch
  })

  const statusStyles: Record<string, string> = {
    Upcoming: 'bg-green-100 text-green-700',
    Ongoing: 'bg-blue-100 text-blue-700',
    Past: 'bg-slate-100 text-slate-600',
  }

  const pendingCount = attendees.filter((attendee) => attendee.status === 'Pending').length

  const declinedCount = attendees.filter((attendee) => attendee.status === 'Declined').length

  // Exclude users who have already been invited
  const availableToInvite = availableUsers.filter(
    (user) =>
      !attendees.some(
        (attendee) =>
          attendee.userId === String(user.id) ||
          attendee.email.toLowerCase() === user.email.toLowerCase(),
      ),
  )

  // Search by first name, last name, or email
  const filteredUsers = availableToInvite.filter((user) => {
    const fullName = `${user.firstName} ${user.lastName}`.toLowerCase()
    const search = searchTerm.toLowerCase()

    return fullName.includes(search) || user.email.toLowerCase().includes(search)
  })

  // Select or deselect a user
  const toggleUserSelection = (userId: number) => {
    setSelectedUsers((previous) =>
      previous.includes(userId) ? previous.filter((id) => id !== userId) : [...previous, userId],
    )
  }

  // Invite selected users
  const handleInvite = () => {
    const newAttendees: Attendee[] = availableToInvite.map((invitedUser) => ({
      id: String(invitedUser.id),
      userId: String(invitedUser.id),
      firstName: invitedUser.firstName,
      lastName: invitedUser.lastName,
      email: invitedUser.email,
      status: 'Pending',
    }))

    if (newAttendees.length > 0) {
      onInviteAttendees?.(newAttendees)
    }

    setSelectedUsers([])
    setSearchTerm('')
    setIsInviteModalOpen(false)
  }

  // Delete the event, once confirmed
  const handleDelete = async () => {
    if (!onDelete || deleting) return
    setDeleting(true)
    setDeleteError('')
    try {
      await onDelete()
    } catch (error) {
      setDeleteError(
        error instanceof ApiError
          ? error.messages.join(' ')
          : 'Could not delete the event. Check your connection and try again.',
      )
    } finally {
      setDeleting(false)
    }
  }

  const handleRegister = async () => {
    if (registrationSubmitting) return

    if (referralSource === 'Other' && !referralOther.trim()) {
      setRegistrationError('Please explain how you heard about this event.')
      return
    }

    setRegistrationSubmitting(true)
    setRegistrationError('')

    try {
      const registration = await createRegistration(String(event.id), {
        referralSource: referralSource || 'Unknown',
        ...(referralSource === 'Other' ? { referralOther: referralOther.trim() } : {}),
      })

      setMyRegistration(registration)
      setIsRegistrationOpen(false)
      setReferralSource('')
      setReferralOther('')
    } catch (error) {
      setRegistrationError(
        error instanceof ApiError
          ? error.messages.join(' ')
          : 'Could not submit your registration. Please try again.',
      )
    } finally {
      setRegistrationSubmitting(false)
    }
  }

  const handleRegistrationDecision = async (
    registrationId: string,
    status: 'accepted' | 'declined',
  ) => {
    setRegistrationError('')

    try {
      const updated = await updateRegistration(String(event.id), registrationId, status)

      setRegistrations((previous) =>
        previous.map((registration) =>
          registration.id === updated.id
            ? { ...registration, status: updated.status }
            : registration,
        ),
      )
    } catch (error) {
      setRegistrationError(
        error instanceof ApiError
          ? error.messages.join(' ')
          : 'Could not update this registration.',
      )
    }
  }

  // Remove an attendee
  const handleRemoveAttendee = (attendee: Attendee) => {
    onRemoveAttendee?.(attendee.id)
  }

  //   const formattedDate = event.date
  //     ? new Date(`${event.date}T00:00:00`).toLocaleDateString('en-US', {
  //         weekday: 'long',
  //         month: 'long',
  //         day: 'numeric',
  //         year: 'numeric',
  //       })
  //     : 'Date not specified'

  //   const formattedTime = event.time
  //     ? new Date(`2000-01-01T${event.time}`).toLocaleTimeString('en-US', {
  //         hour: 'numeric',
  //         minute: '2-digit',
  //       })
  //     : 'Time not specified'

  useEffect(() => {
    let cancelled = false

    async function loadRegistrations() {
      if (!event.rsvpEnabled) {
        setRegistrationLoading(false)
        return
      }

      setRegistrationLoading(true)
      setRegistrationError('')

      try {
        if (isHost) {
          // Organizers only need to retrieve registrations for their event.
          const results = await fetchEventRegistrations(String(event.id))

          if (!cancelled) {
            setRegistrations(results)
          }
        } else {
          // Regular users only need to retrieve their own registration.
          const result = await fetchMyRegistration(String(event.id))

          if (!cancelled) {
            setMyRegistration(result)
          }
        }
      } catch (error) {
        if (!cancelled) {
          setRegistrationError(error instanceof ApiError ? error.messages.join(' ') : '')
        }
      } finally {
        if (!cancelled) {
          setRegistrationLoading(false)
        }
      }
    }

    loadRegistrations()

    return () => {
      cancelled = true
    }
  }, [event.id, event.rsvpEnabled, isHost])

  return (
    <div className={`${isHost === true ? 'mx-auto' : 'mx-auto w-full max-w-5xl'}`}>
      {/* Back Button */}
      <button
        onClick={onBack}
        className="mb-5 flex items-center gap-2 text-sm font-semibold text-slate-500 transition hover:text-indigo-600"
      >
        <ArrowLeft size={18} />
        Back to Events
      </button>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-200/50">
        <div
          className={`${isHost === true ? 'flex flex-col 2xl:flex-row' : 'flex flex-col mx-w-4xl'}`}
        >
          {/* Main Card */}
          <div className={`${isHost === true ? 'flex-1 w-full 2xl:w-1/2' : 'flex-1 w-full'}`}>
            {/* Event Image */}
            <div className="relative h-64 bg-indigo-50 sm:h-80">
              {event.image ? (
                <img src={event.image} alt={event.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center">
                  <ImageIcon size={60} className="text-indigo-300" />
                </div>
              )}

              {event.status && (
                <span
                  className={`absolute right-5 top-5 rounded-full px-4 py-2 text-xs font-bold ${
                    statusStyles[event.status] || 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {event.status}
                </span>
              )}
            </div>
            {/* Event Header */}
            <div className="flex flex-col gap-4 border-b border-slate-100 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                  {event.eventType || 'Event'}
                </span>

                <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                  {event.title}
                </h1>

                <p className="mt-2 text-sm text-slate-500">Event overview and information</p>
              </div>

              {isHost && (
                <div className="flex shrink-0 flex-wrap gap-3">
                  {onDelete && (
                    <button
                      onClick={() => {
                        setDeleteError('')
                        setIsDeleteOpen(true)
                      }}
                      className="flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-white px-5 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-50"
                    >
                      <Trash2 size={17} />
                      Delete
                    </button>
                  )}

                  <button
                    onClick={onEdit}
                    className="flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-indigo-700"
                  >
                    <Edit size={17} />
                    Edit Event
                  </button>
                </div>
              )}
            </div>

            {/* Delete confirmation. It cannot be closed while the event is being deleted. */}
            <Dialog
              open={isDeleteOpen}
              onOpenChange={(open) => {
                if (!deleting) setIsDeleteOpen(open)
              }}
            >
              <DialogContent showCloseButton={false}>
                <DialogHeader>
                  <DialogTitle>Delete this event?</DialogTitle>
                  <DialogDescription>
                    “{event.title}” and its guest list will be removed for good. This cannot be
                    undone.
                  </DialogDescription>
                </DialogHeader>

                {deleteError && (
                  <p role="alert" className="text-sm text-destructive">
                    {deleteError}
                  </p>
                )}

                <DialogFooter>
                  <Button
                    variant="outline"
                    disabled={deleting}
                    onClick={() => setIsDeleteOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button variant="destructive" disabled={deleting} onClick={handleDelete}>
                    {deleting ? 'Deleting...' : 'Delete event'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            {/* Event Information */}
            <div className="grid grid-cols-1 gap-5 p-6 sm:grid-cols-2 sm:p-8">
              {/* Date */}
              <div className="flex gap-4 rounded-xl border border-slate-100 bg-slate-50 p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-600">
                  <CalendarDays size={22} />
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-400">Event Date</p>
                  <p className="mt-1 text-sm font-bold text-slate-800">{event.date}</p>
                </div>
              </div>

              {/* Time */}
              <div className="flex gap-4 rounded-xl border border-slate-100 bg-slate-50 p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-purple-100 text-purple-600">
                  <Clock size={22} />
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-400">Event Time</p>
                  <p className="mt-1 text-sm font-bold text-slate-800">{event.time}</p>
                </div>
              </div>

              {/* Location */}
              <div className="flex gap-4 rounded-xl border border-slate-100 bg-slate-50 p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-600">
                  <MapPin size={22} />
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-400">Location</p>
                  <p className="mt-1 text-sm font-bold text-slate-800">
                    {event.location || 'Location not specified'}
                  </p>
                </div>
              </div>

              {/* Event Type */}
              <div className="flex gap-4 rounded-xl border border-slate-100 bg-slate-50 p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-600">
                  <ImageIcon size={22} />
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-400">Event Type</p>
                  <p className="mt-1 text-sm font-bold text-slate-800">
                    {event.eventType || 'Not specified'}
                  </p>
                </div>
              </div>

              {/* Maximum Guests */}
              {event.maxGuests !== undefined && (
                <div className="flex gap-4 rounded-xl border border-slate-100 bg-slate-50 p-5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-green-100 text-green-600">
                    <Users size={22} />
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-400">Guest Capacity</p>
                    <p className="mt-1 text-sm font-bold text-slate-800">
                      {event.maxGuests} Guests
                    </p>
                  </div>
                </div>
              )}

              {/* Admission Price */}
              {event.admissionPrice !== undefined && (
                <div className="flex gap-4 rounded-xl border border-slate-100 bg-slate-50 p-5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600">
                    <DollarSign size={22} />
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-400">Admission Price</p>
                    <p className="mt-1 text-sm font-bold text-slate-800">
                      {event.admissionPrice === 0 ? 'Free' : `$${event.admissionPrice}`}
                    </p>
                  </div>
                </div>
              )}
            </div>
            {/* Description */}
            <div className="border-t border-slate-100 p-6 sm:p-8">
              <h2 className="text-lg font-bold text-slate-900">About This Event</h2>

              <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-600">
                {event.description || 'No event description provided.'}
              </p>
            </div>
          </div>
          <div className={`${isHost === true ? 'flex-1 w-full 2xl:w-1/2' : 'flex-1 w-full'}`}>
            {/* Event management tabs */}
            {isHost && (
              <section className="flex items-center text-center justify-center min-w-0 overflow-hidden bg-white shadow-slate-200/50">
                <div className="border-b border-slate-100 p-4 sm:p-5">
                  <div
                    className="flex flex-wrap gap-2"
                    role="tablist"
                    aria-label="Event management sections"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'registrations'}
                      onClick={() => setActiveTab('registrations')}
                      className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition ${
                        activeTab === 'registrations'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      Registrations
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'attendees'}
                      onClick={() => setActiveTab('attendees')}
                      className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition ${
                        activeTab === 'attendees'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      Attendees
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'metrics'}
                      onClick={() => setActiveTab('metrics')}
                      className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition ${
                        activeTab === 'metrics'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      Metrics
                    </button>
                  </div>
                </div>
              </section>
            )}

            <div className="">
              {activeTab === 'registrations' && (
                <div role="tabpanel">
                  {/* Registration */}
                  {event.rsvpEnabled && (
                    <div className="border-t border-slate-100 p-6 sm:p-8">
                      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                        <div>
                          <h2 className="text-lg font-bold text-slate-900">Event Registration</h2>
                          <p className="mt-1 text-sm text-slate-500">
                            {isHost
                              ? 'Review and manage registration requests.'
                              : 'Register your interest in attending this event.'}
                          </p>
                        </div>

                        {!isHost && (
                          <div>
                            {registrationLoading ? (
                              <Button disabled variant="outline">
                                Checking registration...
                              </Button>
                            ) : myRegistration ? (
                              <span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-4 py-2 text-sm font-semibold capitalize text-indigo-700">
                                <ClipboardList size={17} />
                                Registration: {myRegistration.status}
                              </span>
                            ) : (
                              <Button
                                onClick={() => {
                                  setRegistrationError('')
                                  setIsRegistrationOpen(true)
                                }}
                                disabled={!event.rsvpEnabled}
                              >
                                Register for Event
                              </Button>
                            )}
                          </div>
                        )}

                        {isHost && (
                          <div className="rounded-full bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700">
                            {registrations.length} Registration
                            {registrations.length !== 1 ? 's' : ''}
                          </div>
                        )}
                      </div>

                      {registrationError && (
                        <p role="alert" className="mt-4 text-sm text-destructive">
                          {registrationError}
                        </p>
                      )}

                      {/* Organizer registration list */}
                      {isHost && (
                        <div className="mt-6 space-y-3">
                          {registrationLoading ? (
                            <p className="text-sm text-slate-500">Loading registrations...</p>
                          ) : registrations.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                              <ClipboardList className="mx-auto mb-2 text-slate-400" />
                              <p className="font-semibold text-slate-700">No registrations yet</p>
                              <p className="mt-1 text-sm text-slate-500">
                                New registration requests will appear here.
                              </p>
                            </div>
                          ) : (
                            registrations.map((registration) => (
                              <div
                                key={registration.id}
                                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center"
                              >
                                <div>
                                  <p className="font-semibold text-slate-800">
                                    {registration.firstName} {registration.lastName}
                                  </p>
                                  <p className="text-sm text-slate-500">{registration.email}</p>
                                  <p className="mt-1 text-xs text-slate-500">
                                    Heard about event: {registration.referralSource}
                                    {registration.referralSource === 'Other' &&
                                      registration.referralOther &&
                                      ` — ${registration.referralOther}`}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${
                                      registration.status === 'accepted'
                                        ? 'bg-green-100 text-green-700'
                                        : registration.status === 'declined'
                                          ? 'bg-red-100 text-red-700'
                                          : 'bg-amber-100 text-amber-700'
                                    }`}
                                  >
                                    {registration.status}
                                  </span>

                                  {registration.status === 'open' && (
                                    <>
                                      <Button
                                        size="sm"
                                        onClick={() =>
                                          handleRegistrationDecision(registration.id, 'accepted')
                                        }
                                      >
                                        Accept
                                      </Button>

                                      <Button
                                        size="sm"
                                        variant="destructive"
                                        onClick={() =>
                                          handleRegistrationDecision(registration.id, 'declined')
                                        }
                                      >
                                        Decline
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Registration Modal */}
                  <Dialog
                    open={isRegistrationOpen}
                    onOpenChange={(open) => {
                      if (!registrationSubmitting) {
                        setIsRegistrationOpen(open)
                        if (!open) setRegistrationError('')
                      }
                    }}
                  >
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Register for {event.title}</DialogTitle>
                        <DialogDescription>
                          Confirm your information and tell us how you heard about this event.
                        </DialogDescription>
                      </DialogHeader>

                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-sm font-medium text-slate-700">First Name</label>
                            <input
                              value={currentUser.firstName}
                              readOnly
                              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                            />
                          </div>

                          <div>
                            <label className="text-sm font-medium text-slate-700">Last Name</label>
                            <input
                              value={currentUser.lastName}
                              readOnly
                              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-sm font-medium text-slate-700">Email</label>
                          <input
                            value={currentUser.email}
                            readOnly
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                          />
                        </div>

                        <div>
                          <label className="text-sm font-medium text-slate-700">
                            How did you hear about this event?
                          </label>
                          <select
                            value={referralSource}
                            onChange={(e) =>
                              setReferralSource(e.target.value as ReferralSource | '')
                            }
                            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                          >
                            <option value="">Select an option</option>
                            <option value="Email">Email</option>
                            <option value="Social Media">Social Media</option>
                            <option value="Referral">Referral</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>

                        {referralSource === 'Other' && (
                          <div>
                            <label className="text-sm font-medium text-slate-700">
                              Please tell us how you heard about the event
                            </label>
                            <textarea
                              value={referralOther}
                              onChange={(e) => setReferralOther(e.target.value)}
                              maxLength={250}
                              rows={3}
                              placeholder="Tell us more..."
                              className="mt-1 w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                            />
                          </div>
                        )}

                        {registrationError && (
                          <p role="alert" className="text-sm text-destructive">
                            {registrationError}
                          </p>
                        )}
                      </div>

                      <DialogFooter>
                        <Button
                          variant="outline"
                          disabled={registrationSubmitting}
                          onClick={() => setIsRegistrationOpen(false)}
                        >
                          Cancel
                        </Button>

                        <Button
                          disabled={
                            registrationSubmitting ||
                            (referralSource === 'Other' && !referralOther.trim())
                          }
                          onClick={handleRegister}
                        >
                          {registrationSubmitting ? 'Submitting...' : 'Submit Registration'}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                </div>
              )}
            </div>

            <div className="">
              {activeTab === 'attendees' && (
                <div role="tabpanel">
                  {/* Attendees */}
                  {isHost && (
                    <div className="border-t border-slate-100 p-6 sm:p-8">
                      {/* Section Header */}
                      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                        <div>
                          <h2 className="text-lg font-bold text-slate-900">Attendees</h2>
                          <p className="mt-1 text-sm text-slate-500">
                            View and manage event guests and their invitation responses.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <div className="flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700">
                            <Users size={17} />
                            {attendees.length} Total
                          </div>

                          {onInviteAttendees && (
                            <button
                              onClick={() => setIsInviteModalOpen(true)}
                              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
                            >
                              <UserPlus size={17} />
                              Invite Members
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Check-in Statistics */}
                      <div className="grid grid-cols-3 gap-3 mb-5">
                        <div className="rounded-xl bg-emerald-50 p-4">
                          <p className="text-2xl font-bold text-emerald-700">{checkedInCount}</p>
                          <p className="text-sm text-emerald-700">Checked In</p>
                        </div>

                        <div className="rounded-xl bg-indigo-50 p-4">
                          <p className="text-2xl font-bold text-indigo-700">{acceptedCount}</p>
                          <p className="text-sm text-indigo-700">Accepted</p>
                        </div>

                        <div className="rounded-xl bg-slate-100 p-4">
                          <p className="text-2xl font-bold text-slate-700">{checkInPercentage}%</p>
                          <p className="text-sm text-slate-600">Check-in Rate</p>
                        </div>
                      </div>

                      <div className="mb-6">
                        <div className="mb-2 flex justify-between text-sm">
                          <span className="font-medium text-gray-700">Check-in Progress</span>

                          <span className="text-gray-500">
                            {checkedInCount} of {acceptedCount} attendees
                          </span>
                        </div>

                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-gray-200">
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${checkInPercentage}%` }}
                          />
                        </div>
                      </div>

                      {/* Attendee Status Filters */}
                      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedAttendeeStatus(
                              selectedAttendeeStatus === 'Accepted' ? 'All' : 'Accepted',
                            )
                          }
                          className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                            selectedAttendeeStatus === 'Accepted'
                              ? 'border-green-600 bg-green-600 text-white shadow-sm'
                              : 'border-green-200 bg-green-50 text-green-700 hover:bg-green-100'
                          }`}
                        >
                          <CheckCircle2 size={17} />
                          Accepted ({acceptedCount})
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setSelectedAttendeeStatus(
                              selectedAttendeeStatus === 'Pending' ? 'All' : 'Pending',
                            )
                          }
                          className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                            selectedAttendeeStatus === 'Pending'
                              ? 'border-amber-600 bg-amber-500 text-white shadow-sm'
                              : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100'
                          }`}
                        >
                          <Clock size={17} />
                          Pending ({pendingCount})
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setSelectedAttendeeStatus(
                              selectedAttendeeStatus === 'Declined' ? 'All' : 'Declined',
                            )
                          }
                          className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                            selectedAttendeeStatus === 'Declined'
                              ? 'border-red-600 bg-red-600 text-white shadow-sm'
                              : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                          }`}
                        >
                          <XCircle size={17} />
                          Declined ({declinedCount})
                        </button>
                      </div>

                      {/* Search Attendees */}
                      <div className="relative mb-5">
                        <Search
                          size={18}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />

                        <input
                          type="text"
                          value={attendeeSearch}
                          onChange={(e) => setAttendeeSearch(e.target.value)}
                          placeholder="Search attendees by name or email..."
                          className="w-full rounded-lg border border-slate-200 py-3 pl-10 pr-4 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                        />
                      </div>

                      {/* Active Filter Information */}
                      <div className="mb-3 flex items-center justify-between">
                        <p className="text-sm font-semibold text-slate-700">
                          {selectedAttendeeStatus === 'All'
                            ? 'All Attendees'
                            : `${selectedAttendeeStatus} Attendees`}
                        </p>

                        <span className="text-xs text-slate-500">
                          {filteredAttendees.length} found
                        </span>
                      </div>

                      {/* Attendee List */}
                      {filteredAttendees.length > 0 ? (
                        <div
                          className={`space-y-3 ${
                            filteredAttendees.length > 5 ? 'max-h-[450px] overflow-y-auto pr-2' : ''
                          }`}
                        >
                          {filteredAttendees.map((attendee) => (
                            <div
                              key={attendee.id}
                              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-100 p-4 transition hover:border-indigo-200 hover:bg-slate-50 sm:flex-row sm:items-center"
                            >
                              {/* Attendee Information */}
                              <div className="flex min-w-0 items-center gap-3">
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
                                  {attendee.firstName.charAt(0)}
                                  {attendee.lastName.charAt(0)}
                                </div>

                                <div className="min-w-0">
                                  <p className="font-semibold text-slate-800">
                                    {attendee.firstName} {attendee.lastName}
                                  </p>
                                  <p className="truncate text-sm text-slate-500">
                                    {attendee.email}
                                  </p>
                                </div>

                                {/* Check-in Toggle Button */}
                                {attendee.status === 'Accepted' && onCheckInAttendee && (
                                  <button
                                    type="button"
                                    onClick={() => onCheckInAttendee(attendee.id)}
                                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                                      attendee.checkedInAt
                                        ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                                        : 'bg-indigo-600 text-white hover:bg-indigo-700'
                                    }`}
                                  >
                                    <CheckCircle2 size={15} />
                                    {attendee.checkedInAt ? 'Checked In' : 'Check In'}
                                  </button>
                                )}
                              </div>

                              {/* RSVP Status, Check-in, and Remove Button */}
                              <div className="flex flex-wrap items-center gap-3">
                                {/* RSVP Status */}
                                {attendee.status === 'Accepted' && (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1.5 text-xs font-semibold text-green-700">
                                    <CheckCircle2 size={14} />
                                    Accepted
                                  </span>
                                )}

                                {attendee.status === 'Pending' && (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-700">
                                    <Clock size={14} />
                                    Pending
                                  </span>
                                )}

                                {attendee.status === 'Declined' && (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3 py-1.5 text-xs font-semibold text-red-700">
                                    <XCircle size={14} />
                                    Declined
                                  </span>
                                )}

                                {/* Remove Attendee */}
                                {onRemoveAttendee && (
                                  <button
                                    onClick={() => handleRemoveAttendee(attendee)}
                                    title="Remove attendee"
                                    className="rounded-lg p-2 transition text-white text-xs bg-red-400 hover:bg-red-800"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                          <Users size={30} className="mx-auto mb-3 text-slate-400" />

                          <p className="font-semibold text-slate-700">No attendees found</p>

                          <p className="mt-1 text-sm text-slate-500">
                            Try changing your status filter or search term.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            {activeTab === 'metrics' && isHost && (
              <EventMetrics event={event} attendees={attendees} />
            )}
            {/* Invite Members Modal */}
            {isInviteModalOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
                <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
                  {/* Modal Header */}
                  <div className="flex items-center justify-between border-b border-slate-100 p-6">
                    <div>
                      <h2 className="text-xl font-bold text-slate-900">Invite Members</h2>
                      <p className="mt-1 text-sm text-slate-500">
                        Select people to invite to {event.title}.
                      </p>
                    </div>

                    <button
                      onClick={() => {
                        setIsInviteModalOpen(false)
                        setSelectedUsers([])
                        setSearchTerm('')
                      }}
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X size={20} />
                    </button>
                  </div>

                  {/* Search */}
                  <div className="p-6 pb-3">
                    <div className="relative">
                      <Search
                        size={18}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      />

                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Search by name or email..."
                        className="w-full rounded-lg border border-slate-200 py-3 pl-10 pr-4 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                      />
                    </div>

                    <div className="mt-4 flex items-center justify-between">
                      <p className="text-sm font-semibold text-slate-700">Available Members</p>

                      <span className="text-xs font-medium text-indigo-600">
                        {selectedUsers.length} selected
                      </span>
                    </div>
                  </div>

                  {/* User List */}
                  <div className="max-h-72 space-y-2 overflow-y-auto px-6 pb-5">
                    {filteredUsers.length > 0 ? (
                      filteredUsers.map((user) => {
                        const isSelected = selectedUsers.includes(user.id)

                        return (
                          <button
                            key={user.id}
                            type="button"
                            onClick={() => toggleUserSelection(user.id)}
                            className={`flex w-full items-center justify-between rounded-xl border p-3 text-left transition ${
                              isSelected
                                ? 'border-indigo-300 bg-indigo-50'
                                : 'border-slate-100 hover:border-indigo-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
                                {user.firstName.charAt(0)}
                                {user.lastName.charAt(0)}
                              </div>

                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-slate-800">
                                  {user.firstName} {user.lastName}
                                </p>
                                <p className="truncate text-xs text-slate-500">{user.email}</p>
                              </div>
                            </div>

                            <div
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                                isSelected
                                  ? 'border-indigo-600 bg-indigo-600 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            ></div>
                          </button>
                        )
                      })
                    ) : (
                      <div className="py-8 text-center">
                        <Users size={30} className="mx-auto mb-3 text-slate-300" />

                        <p className="font-semibold text-slate-700">No members found</p>

                        <p className="mt-1 text-sm text-slate-500">
                          Try another name or email address.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Modal Footer */}
                  <div className="flex flex-col-reverse gap-3 border-t border-slate-100 bg-slate-50 p-5 sm:flex-row sm:justify-end">
                    <button
                      onClick={() => {
                        setIsInviteModalOpen(false)
                        setSelectedUsers([])
                        setSearchTerm('')
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100"
                    >
                      Cancel
                    </button>

                    <button
                      onClick={handleInvite}
                      disabled={selectedUsers.length === 0}
                      className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Invite {selectedUsers.length > 0 ? selectedUsers.length : ''} Members
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * A placeholder with the layout of `EventDetails`, shown while the event is being loaded. The
 * back button works, so the page can be left without waiting.
 */
export function EventDetailsSkeleton({ onBack }: { onBack: () => void }) {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <button
        onClick={onBack}
        className="mb-5 flex items-center gap-2 text-sm font-semibold text-slate-500 transition hover:text-indigo-600"
      >
        <ArrowLeft size={18} />
        Back to Events
      </button>

      <div
        role="status"
        aria-label="Loading the event"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-200/50"
      >
        {/* Image */}
        <Skeleton className="h-64 rounded-none sm:h-80" />

        {/* Header: type, title, subtitle and the edit button */}
        <div className="flex flex-col gap-4 border-b border-slate-100 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex-1">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="mt-3 h-8 w-2/3" />
            <Skeleton className="mt-3 h-4 w-48" />
          </div>

          <Skeleton className="h-11 w-32 shrink-0 rounded-lg" />
        </div>

        {/* Information tiles */}
        <div className="grid grid-cols-1 gap-5 p-6 sm:grid-cols-2 sm:p-8">
          {Array.from({ length: 6 }, (_, index) => (
            <div
              key={index}
              className="flex gap-4 rounded-xl border border-slate-100 bg-slate-50 p-5"
            >
              <Skeleton className="h-11 w-11 shrink-0 rounded-lg bg-indigo-100" />

              <div className="flex-1">
                <Skeleton className="h-3 w-20 bg-indigo-100" />
                <Skeleton className="mt-2.5 h-4 w-36 bg-indigo-100" />
              </div>
            </div>
          ))}
        </div>

        {/* Description */}
        <div className="border-t border-slate-100 p-6 sm:p-8">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="mt-5 h-4 w-full" />
          <Skeleton className="mt-3 h-4 w-11/12" />
          <Skeleton className="mt-3 h-4 w-3/5" />
        </div>

        {/* Attendees */}
        <div className="border-t border-slate-100 p-6 sm:p-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex-1">
              <Skeleton className="h-6 w-28" />
              <Skeleton className="mt-3 h-4 w-80 max-w-full" />
            </div>

            <Skeleton className="h-10 w-40 shrink-0 rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  )
}
