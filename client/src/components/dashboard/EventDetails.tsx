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
  Copy,
  Mail,
  MailWarning,
  UserCheck,
} from 'lucide-react'

import type { InvitationResponse, Registration, ReferralSource } from '../../types/event'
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
  formatEventEnd,
  updateRegistration,
} from '@/lib/events'
import {
  attendOwnEvent,
  fetchEventInvitations,
  fetchMyInvitation,
  invitationLink,
  inviteGuests,
  removeInvitation,
  resendInvitationEmail,
  setGuestCheckedIn,
  type Invitation,
} from '@/lib/invitations'
import type { User } from '@/lib/auth'
import type { EventData } from './CreateEvent'
import EmailTemplateSelect from './EmailTemplateSelect'
import InviteGuestDialog, { type GuestDetails } from './InviteGuestDialog'
import EventMetrics from './EventMetrics'
import EventInsights from './EventInsights'
import { tabsOf, type EventTab } from './dashboardRoutes'

const responseOf: Record<Invitation['status'], InvitationResponse> = {
  pending: 'Pending',
  accepted: 'Accepted',
  declined: 'Declined',
}

interface EventDetailsProps {
  event: EventData & {
    status?: string
    maxGuests?: number
    admissionPrice?: number
    rsvpEnabled?: boolean
    hostId?: string | null
    /** The start and end as the API has them (ISO 8601), to show when the event ends. */
    startsAt?: string
    endsAt?: string | null
  }
  onEdit: () => void
  onBack: () => void
  /**
   * Deletes the event; the button is left out when this is. A rejected promise keeps the
   * confirmation open and shows why (the messages of an `ApiError`).
   */
  onDelete?: () => Promise<void>
  currentUser: User
  isHost: boolean
  /**
   * The host's tab to show, when the page that shows this one keeps it (in the URL, say). A tab
   * the event does not have shows its first tab instead. Left out, the tabs keep their own state.
   */
  tab?: EventTab
  /** Called with the tab the host picked, instead of switching to it, when `tab` is given. */
  onTabChange?: (tab: EventTab) => void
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

/** A guest's profile picture, or their initials when they have none or it does not load. */
function GuestAvatar({ url, initials }: { url: string | null; initials: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  if (url && url !== failedUrl) {
    return (
      <img
        src={url}
        alt=""
        // Some providers refuse to serve a picture to a page that says where it is shown.
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
        className="h-11 w-11 shrink-0 rounded-full object-cover"
      />
    )
  }
  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">
      {initials}
    </div>
  )
}

export default function EventDetails({
  event,
  onEdit,
  onBack,
  onDelete,
  currentUser,
  isHost,
  tab,
  onTabChange,
}: EventDetailsProps) {
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false)
  // Which of the host's email templates the invited guest gets; null for the standard email.
  const [inviteTemplateId, setInviteTemplateId] = useState<string | null>(null)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  // The guests of the event, from the server. Only the host can load them. `null` until then.
  const [invitations, setInvitations] = useState<Invitation[] | null>(null)
  const [invitationsFailed, setInvitationsFailed] = useState(false)
  const [invitationsAttempt, setInvitationsAttempt] = useState(0)
  // What the last action on the guest list led to, and the guest an action is running for.
  const [guestNotice, setGuestNotice] = useState('')
  const [guestError, setGuestError] = useState('')
  const [busyGuest, setBusyGuest] = useState<string | null>(null)
  // The guests whose check-in is on its way to the server, by invitation id. Several can be at
  // once: at the door the host does not wait for one guest before ticking off the next.
  const [checkingIn, setCheckingIn] = useState<ReadonlySet<string>>(new Set())
  // The guest the host is asked about before they are taken off the list.
  const [removing, setRemoving] = useState<{ id: string; email: string; name: string } | null>(null)
  const [selectedAttendeeStatus, setSelectedAttendeeStatus] = useState<
    'All' | 'Accepted' | 'Pending' | 'Declined'
  >('All')
  const [attendeeSearch, setAttendeeSearch] = useState('')
  // Registration modal
  const [isRegistrationOpen, setIsRegistrationOpen] = useState(false)
  const [referralSource, setReferralSource] = useState<ReferralSource | ''>('')
  const [referralOther, setReferralOther] = useState('')

  // The signed-in user's own invitation, when they are not the host: an invited guest answers
  // that instead of registering. `undefined` until the server has said.
  const [myInvitation, setMyInvitation] = useState<Invitation | null | undefined>(
    isHost ? null : undefined,
  )

  // Registration data
  const [myRegistration, setMyRegistration] = useState<Registration | null>(null)
  const [registrations, setRegistrations] = useState<Registration[]>([])

  // Loading and error handling
  const [registrationLoading, setRegistrationLoading] = useState(false)
  const [registrationSubmitting, setRegistrationSubmitting] = useState(false)
  const [registrationError, setRegistrationError] = useState('')

  // Handle oragnaizer options
  const tabs = tabsOf(event)
  // Registrations are for public events only; a private event is by email invitation only.
  const takesRegistrations = tabs.includes('registrations')
  const [ownTab, setOwnTab] = useState<EventTab>(tabs[0]!)
  const wantedTab = tab ?? ownTab
  // A visitor has no tabs: they only see the registration section.
  const activeTab: EventTab = !isHost
    ? 'registrations'
    : tabs.includes(wantedTab)
      ? wantedTab
      : tabs[0]!
  const setActiveTab = (next: EventTab) => (onTabChange ?? setOwnTab)(next)

  const eventId = String(event.id)
  // An event that is over takes nothing more: no registrations, no new guests and no answers.
  const ended = event.status === 'Past'
  const registrationOpen = !ended
  // When it ends, next to when it starts. Null for an event without an end time.
  const endsAt =
    event.startsAt && event.endsAt
      ? formatEventEnd({ startsAt: event.startsAt, endsAt: event.endsAt })
      : null

  // The host's own place on the guest list, which they take with "You are attending".
  const ownEmail = currentUser.email.toLowerCase()
  const ownInvitation = invitations?.find((invitation) => invitation.email === ownEmail)
  const attending = ownInvitation?.status === 'accepted'

  // The invitations in the shape the list below works with.
  const attendees = (invitations ?? []).map((invitation) => ({
    id: invitation.id,
    userId: invitation.userId ?? null,
    firstName: invitation.firstName ?? '',
    lastName: invitation.lastName ?? '',
    email: invitation.email,
    phone: invitation.phone,
    status: responseOf[invitation.status],
    // Kept by the server, so it is still there after a reload and on the host's other devices.
    checkedInAt: invitation.checkedInAt ?? null,
    token: invitation.token,
    hasAccount: invitation.userId !== null,
    avatarUrl: invitation.avatarUrl ?? null,
    // The host, who put themselves on the list.
    isYou: invitation.email === ownEmail,
    // Only worth saying while the guest can still answer: an email to a guest who has answered
    // is not missed, nor one to an event that is over, and the made-up guests of the sample
    // events were never emailed.
    emailMissing: !ended && invitation.status === 'pending' && invitation.emailSentAt === null,
  }))
  type Guest = (typeof attendees)[number]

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

  const reportGuestError = (error: unknown, fallback: string) => {
    setGuestNotice('')
    setGuestError(error instanceof ApiError ? error.messages.join(' ') : fallback)
  }

  // Invite the guest from the dialog. The server emails them their link.
  const handleInvite = async (guest: GuestDetails) => {
    // The server refuses it too; this says so before anything is sent.
    if (guest.email === currentUser.email.toLowerCase()) {
      return 'That is your own email address. You are hosting this event, so you cannot invite yourself.'
    }
    const result = await inviteGuests(
      eventId,
      [
        {
          email: guest.email,
          firstName: guest.firstName || null,
          lastName: guest.lastName || null,
          phone: guest.phone || null,
        },
      ],
      inviteTemplateId,
    )
    const [invited] = result.invitations
    if (!invited) return `${guest.email} is already invited to this event.`

    setInvitations((current) => [...(current ?? []), invited])
    setGuestError('')
    setGuestNotice(
      invited.emailSentAt
        ? `An invitation was emailed to ${invited.email}.`
        : `${invited.email} is invited, but the email could not be sent. Send it again or copy their link below.`,
    )
  }

  // The host says they are going themselves, or takes that back
  const handleToggleAttending = async () => {
    if (busyGuest) return
    setBusyGuest('host')
    try {
      if (attending && ownInvitation) {
        await removeInvitation(eventId, ownInvitation.id)
        setInvitations((current) => current?.filter((item) => item.id !== ownInvitation.id) ?? null)
        setGuestNotice('You are off the guest list.')
      } else {
        const own = await attendOwnEvent(eventId)
        setInvitations((current) =>
          current?.some((item) => item.id === own.id)
            ? current.map((item) => (item.id === own.id ? own : item))
            : [...(current ?? []), own],
        )
        setGuestNotice('You are on the guest list as going.')
      }
      setGuestError('')
    } catch (error) {
      reportGuestError(
        error,
        'Could not change whether you are attending. Check your connection and try again.',
      )
    } finally {
      setBusyGuest(null)
    }
  }

  // Send a guest their invitation email again
  const handleSendEmail = async (guest: Guest) => {
    if (busyGuest) return
    setBusyGuest(guest.id)
    try {
      const emailed = await resendInvitationEmail(eventId, guest.id)
      setInvitations(
        (current) => current?.map((item) => (item.id === emailed.id ? emailed : item)) ?? null,
      )
      setGuestError('')
      setGuestNotice(`An invitation was emailed to ${emailed.email}.`)
    } catch (error) {
      reportGuestError(error, 'Could not send the email. Check your connection and try again.')
    } finally {
      setBusyGuest(null)
    }
  }

  // Copy a guest's personal link, for the host to pass on themselves
  const handleCopyLink = async (guest: Guest) => {
    const link = invitationLink(guest.token)
    setGuestError('')
    try {
      await navigator.clipboard.writeText(link)
      setGuestNotice(
        `The link for ${guest.email} was copied. Anyone who has it can answer for them.`,
      )
    } catch {
      // No clipboard in this browser, or no permission: show the link to copy by hand.
      setGuestNotice(`The link for ${guest.email}: ${link}`)
    }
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
      // An accepted registration puts the user on the guest list: load it again to show them.
      if (updated.status === 'accepted') setInvitationsAttempt((attempt) => attempt + 1)
    } catch (error) {
      setRegistrationError(
        error instanceof ApiError
          ? error.messages.join(' ')
          : 'Could not update this registration.',
      )
    }
  }

  // Check a guest in at the event, or out again. The server keeps it.
  const handleToggleCheckIn = async (guest: Guest) => {
    if (checkingIn.has(guest.id)) return
    setCheckingIn((current) => new Set(current).add(guest.id))
    try {
      const updated = await setGuestCheckedIn(eventId, guest.id, !guest.checkedInAt)
      setInvitations(
        (current) => current?.map((item) => (item.id === updated.id ? updated : item)) ?? null,
      )
      setGuestError('')
    } catch (error) {
      reportGuestError(
        error,
        `Could not check ${guest.email} ${guest.checkedInAt ? 'out' : 'in'}. Check your connection and try again.`,
      )
    } finally {
      setCheckingIn((current) => {
        const rest = new Set(current)
        rest.delete(guest.id)
        return rest
      })
    }
  }

  // Uninvite a guest, once the host has confirmed it: their link stops working
  const handleRemoveAttendee = async () => {
    const guest = removing
    if (!guest || busyGuest) return
    setBusyGuest(guest.id)
    try {
      await removeInvitation(eventId, guest.id)
      setInvitations((current) => current?.filter((item) => item.id !== guest.id) ?? null)
      setGuestError('')
      setGuestNotice(`${guest.email} is no longer invited.`)
    } catch (error) {
      reportGuestError(error, 'Could not remove the guest. Check your connection and try again.')
    } finally {
      setBusyGuest(null)
      // Closed either way: what became of it is said above the guest list.
      setRemoving(null)
    }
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
      // Also for an event that takes no new requests: the ones made before are still there,
      // for the host to review and for a visitor to see what became of theirs.
      if (!takesRegistrations) {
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
  }, [event.id, isHost, takesRegistrations])

  useEffect(() => {
    if (isHost) return
    let cancelled = false
    setMyInvitation(undefined)
    fetchMyInvitation(eventId)
      .then((invitation) => {
        if (!cancelled) setMyInvitation(invitation)
      })
      .catch(() => {
        // Not knowing leaves registering open: the server refuses an invited guest anyway.
        if (!cancelled) setMyInvitation(null)
      })
    return () => {
      cancelled = true
    }
  }, [eventId, isHost])

  // The guest list. It is separate from the registrations above, which are only loaded for
  // an event that takes them.
  useEffect(() => {
    if (!isHost) return
    let cancelled = false
    fetchEventInvitations(eventId)
      .then((loaded) => {
        if (cancelled) return
        setInvitations(loaded)
        setInvitationsFailed(false)
      })
      .catch(() => {
        if (!cancelled) setInvitationsFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [eventId, isHost, invitationsAttempt])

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
                  <p className="mt-1 text-sm font-bold text-slate-800">
                    {event.time}
                    {endsAt && ` – ${endsAt}`}
                  </p>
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
                    {takesRegistrations && (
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
                    )}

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
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'insights'}
                      onClick={() => setActiveTab('insights')}
                      className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition ${
                        activeTab === 'insights'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
                      }`}
                    >
                      Insights
                    </button>
                  </div>
                </div>
              </section>
            )}

            <div className="">
              {activeTab === 'registrations' && (takesRegistrations || myInvitation) && (
                <div role="tabpanel">
                  {/* An invited guest's invitation, in place of registering. */}
                  {myInvitation && (
                    <div className="border-t border-slate-100 p-6 sm:p-8">
                      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                        <div>
                          <h2 className="text-lg font-bold text-slate-900">Your Invitation</h2>
                          <p className="mt-1 text-sm text-slate-500">
                            You are on the guest list of this event.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <span
                            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ${
                              myInvitation.status === 'accepted'
                                ? 'bg-green-50 text-green-700'
                                : myInvitation.status === 'declined'
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            <Mail size={17} />
                            {myInvitation.status === 'accepted'
                              ? "You're going"
                              : myInvitation.status === 'declined'
                                ? 'You declined'
                                : "You're invited"}
                          </span>

                          {registrationOpen && event.rsvpEnabled && (
                            <Button
                              asChild
                              variant={myInvitation.status === 'pending' ? 'default' : 'outline'}
                            >
                              <a href={invitationLink(myInvitation.token)}>
                                {myInvitation.status === 'pending'
                                  ? 'Respond to invitation'
                                  : 'Change your answer'}
                              </a>
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Registration, for a public event: not for a guest who is invited already. */}
                  {takesRegistrations && !myInvitation && (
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
                            {registrationLoading || myInvitation === undefined ? (
                              <Button disabled variant="outline">
                                Checking registration...
                              </Button>
                            ) : myRegistration ? (
                              <span className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-4 py-2 text-sm font-semibold capitalize text-indigo-700">
                                <ClipboardList size={17} />
                                Registration: {myRegistration.status}
                              </span>
                            ) : !registrationOpen ? (
                              <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600">
                                <ClipboardList size={17} />
                                This event has ended
                              </span>
                            ) : !event.rsvpEnabled ? (
                              <span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-600">
                                <ClipboardList size={17} />
                                Registration is closed
                              </span>
                            ) : (
                              <Button
                                onClick={() => {
                                  setRegistrationError('')
                                  setIsRegistrationOpen(true)
                                }}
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

                      {/* Why nothing new comes in, on a tab that would otherwise look broken */}
                      {isHost && !event.rsvpEnabled && (
                        <p className="mt-4 rounded-lg bg-slate-100 px-4 py-3 text-sm text-slate-700">
                          Guest Registration is switched off for this event, so no new requests come
                          in. You can still review the ones below. To take requests again, switch it
                          on under Edit Event, Settings.
                        </p>
                      )}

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

                          {/* The host counts themselves in, or out again */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={attending}
                            onClick={handleToggleAttending}
                            disabled={invitations === null || busyGuest !== null}
                            className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                          >
                            You are attending
                            <span
                              aria-hidden="true"
                              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                                attending ? 'bg-green-600' : 'bg-slate-300'
                              }`}
                            >
                              <span
                                className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform ${
                                  attending ? 'translate-x-4' : ''
                                }`}
                              />
                            </span>
                          </button>

                          {/* Nobody is invited to an event that is over; the server refuses it too. */}
                          <button
                            type="button"
                            onClick={() => setIsInviteModalOpen(true)}
                            disabled={ended}
                            title={ended ? 'This event has ended' : undefined}
                            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <UserPlus size={17} />
                            Invite guest
                          </button>
                        </div>
                      </div>

                      {ended && (
                        <p className="mb-5 rounded-lg bg-slate-100 px-4 py-3 text-sm text-slate-700">
                          This event has ended: guests can no longer be invited, and the ones on the
                          list can no longer answer.
                        </p>
                      )}

                      {guestNotice && (
                        <p
                          role="status"
                          className="mb-5 rounded-lg bg-indigo-50 px-4 py-3 text-sm break-words text-indigo-800"
                        >
                          {guestNotice}
                        </p>
                      )}
                      {guestError && (
                        <p
                          role="alert"
                          className="mb-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700"
                        >
                          {guestError}
                        </p>
                      )}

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
                      {invitations === null ? (
                        invitationsFailed ? (
                          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                            <p className="font-semibold text-slate-700">
                              Could not load the guest list
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setInvitationsFailed(false)
                                setInvitationsAttempt((attempt) => attempt + 1)
                              }}
                              className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
                            >
                              Try again
                            </button>
                          </div>
                        ) : (
                          <p className="p-8 text-center text-sm text-slate-500">
                            Loading the guest list...
                          </p>
                        )
                      ) : filteredAttendees.length > 0 ? (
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
                                <GuestAvatar
                                  url={attendee.avatarUrl}
                                  // A guest who was invited by email only has no name yet.
                                  initials={(
                                    attendee.firstName.charAt(0) + attendee.lastName.charAt(0) ||
                                    attendee.email.charAt(0)
                                  ).toUpperCase()}
                                />

                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-slate-800">
                                    {`${attendee.firstName} ${attendee.lastName}`.trim() ||
                                      attendee.email}
                                    {attendee.isYou && (
                                      <span className="font-normal text-slate-500"> (you)</span>
                                    )}
                                  </p>
                                  <p className="truncate text-sm text-slate-500">
                                    {attendee.email}
                                    {attendee.phone && ` · ${attendee.phone}`}
                                  </p>
                                </div>

                                {/* Check-in Toggle Button */}
                                {attendee.status === 'Accepted' && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleCheckIn(attendee)}
                                    disabled={checkingIn.has(attendee.id)}
                                    aria-pressed={Boolean(attendee.checkedInAt)}
                                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition disabled:opacity-60 ${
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
                                {/* The invitation email did not go out: send it, or pass the link on */}
                                {attendee.emailMissing && (
                                  <>
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                                      <MailWarning size={14} />
                                      Email not sent
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleSendEmail(attendee)}
                                      disabled={busyGuest !== null}
                                      aria-label={`Send the invitation email to ${attendee.email}`}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                                    >
                                      <Mail size={14} />
                                      {busyGuest === attendee.id ? 'Sending...' : 'Send email'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyLink(attendee)}
                                      aria-label={`Copy the invitation link of ${attendee.email}`}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                                    >
                                      <Copy size={14} />
                                      Copy link
                                    </button>
                                  </>
                                )}

                                {/* The invited email is that of a user */}
                                {attendee.hasAccount && (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                                    <UserCheck size={14} />
                                    Has an account
                                  </span>
                                )}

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
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRemoving({
                                      id: attendee.id,
                                      email: attendee.email,
                                      name: `${attendee.firstName} ${attendee.lastName}`.trim(),
                                    })
                                  }
                                  disabled={busyGuest !== null}
                                  title="Remove attendee"
                                  aria-label={`Remove ${attendee.email}`}
                                  className="rounded-lg p-2 transition text-white text-xs bg-red-400 hover:bg-red-800 disabled:opacity-50"
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
                          <Users size={30} className="mx-auto mb-3 text-slate-400" />

                          <p className="font-semibold text-slate-700">
                            {attendees.length === 0
                              ? 'No guests invited yet'
                              : 'No attendees found'}
                          </p>

                          <p className="mt-1 text-sm text-slate-500">
                            {attendees.length === 0
                              ? 'Invite a guest and they get an email with a link to answer.'
                              : 'Try changing your status filter or search term.'}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            {/* Metrics Tab */}
            {activeTab === 'metrics' && isHost && (
              <div className="space-y-6">
                {/* Existing Event Metrics */}
                <EventMetrics event={event} attendees={attendees} registrations={registrations} />
              </div>
            )}
            {/* Insights Tab */}
            {activeTab === 'insights' && isHost && <EventInsights eventId={String(event.id)} />}

            {/* Remove confirmation. It cannot be closed while the guest is being removed. */}
            <Dialog
              open={removing !== null}
              onOpenChange={(open) => {
                if (!open && busyGuest === null) setRemoving(null)
              }}
            >
              <DialogContent showCloseButton={false}>
                <DialogHeader>
                  <DialogTitle>Remove this guest?</DialogTitle>
                  <DialogDescription>
                    {removing?.name ? `${removing.name} (${removing.email})` : removing?.email} will
                    be taken off the guest list, with their answer, and their invitation link will
                    stop working. To have them back you would have to invite them again.
                  </DialogDescription>
                </DialogHeader>

                <DialogFooter>
                  <Button
                    variant="outline"
                    disabled={busyGuest !== null}
                    onClick={() => setRemoving(null)}
                  >
                    Keep guest
                  </Button>
                  <Button
                    variant="destructive"
                    disabled={busyGuest !== null}
                    onClick={handleRemoveAttendee}
                  >
                    {busyGuest !== null ? 'Removing...' : 'Remove guest'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <InviteGuestDialog
              open={isInviteModalOpen}
              onOpenChange={setIsInviteModalOpen}
              description={`They get an email with a personal link to answer the invitation to ${event.title}.`}
              submitLabel="Send invitation"
              onSubmit={handleInvite}
            >
              {/* Only while the dialog is open, so that the templates are not asked for by
                  every event page, and are up to date each time. */}
              {isInviteModalOpen && (
                <EmailTemplateSelect value={inviteTemplateId} onChange={setInviteTemplateId} />
              )}
            </InviteGuestDialog>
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
