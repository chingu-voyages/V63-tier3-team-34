import * as invitationsRepo from '../db/invitations-repo.js'
import type { Event, Invitation } from '../db/schema.js'
import * as eventsService from './events-service.js'
import * as registrationsService from './registrations-service.js'

/** A registration as the host's list has it (db/registrations-repo.ts). */
type RegistrationRow = Awaited<ReturnType<typeof registrationsService.listRegistrations>>[number]

/**
 * How many guests, and how many registrations, are listed one by one. The counts are always of
 * all of them; of a longer list only the newest are spelled out, to keep the request to the
 * model at a size it reads quickly.
 */
export const MAX_LISTED = 200

const DAY_MS = 24 * 60 * 60 * 1000

/** To the minute, which is all an analysis needs: 2026-12-01T18:30Z. */
const minute = (date: Date): string => `${date.toISOString().slice(0, 16)}Z`
const minuteOrNull = (date: Date | null): string | null => (date ? minute(date) : null)

const oneDecimal = (value: number): number => Number(value.toFixed(1))
const cents = (value: number): number => Number(value.toFixed(2))

/** `part` of `whole` in percent, or null when there is nothing to take a share of. */
const percentage = (part: number, whole: number | null): number | null =>
  whole !== null && whole > 0 ? oneDecimal((part / whole) * 100) : null

/** The newest `MAX_LISTED` of a list that is ordered oldest first. */
function newest<T>(rows: T[]): { rows: T[]; omitted: number } {
  const omitted = Math.max(0, rows.length - MAX_LISTED)
  return { rows: rows.slice(omitted), omitted }
}

/**
 * Everything the server knows about an event that says how it is doing, for the model that
 * writes its insights (ai/event-insights.ts): the event as the host set it up, every guest
 * and every registration with what happened to it and when, and the figures of the Analytics
 * tab, worked out here so that the model does not have to do sums.
 *
 * It names nobody. Names, email addresses and phone numbers add nothing to an analysis, and
 * the guests never agreed to have them sent to an AI provider.
 */
export function buildEventInsightsData(
  event: Event,
  invitations: Invitation[],
  registrations: RegistrationRow[],
  now = new Date(),
) {
  const ended = eventsService.hasEnded(event, now)
  const started = event.startsAt <= now

  // The guest list. An invitation is one guest: invited by the host, or put there when the
  // host accepted their registration.
  const accepted = invitations.filter((invitation) => invitation.status === 'accepted')
  const pending = invitations.filter((invitation) => invitation.status === 'pending')
  const declined = invitations.filter((invitation) => invitation.status === 'declined')
  const emailed = invitations.filter((invitation) => invitation.emailSentAt !== null)
  const checkedIn = accepted.filter((invitation) => invitation.checkedInAt !== null)

  // Accepting a registration puts its user on the guest list, so the two meet at the user id.
  const registrantIds = new Set(
    registrations.filter(({ status }) => status === 'accepted').map(({ userId }) => userId),
  )
  const guestByUserId = new Map(
    invitations.flatMap((invitation) =>
      invitation.userId ? [[invitation.userId, invitation] as const] : [],
    ),
  )
  const viaRegistration = (invitation: Invitation): boolean =>
    invitation.userId !== null && registrantIds.has(invitation.userId)
  const hasCheckedIn = (registration: RegistrationRow): boolean => {
    const guest = guestByUserId.get(registration.userId)
    return guest?.status === 'accepted' && guest.checkedInAt !== null
  }

  // Every source that was given, 'Unknown' (the person did not say) among them.
  const bySource: Record<string, { registrations: number; accepted: number; checkedIn: number }> =
    {}
  for (const registration of registrations) {
    const source = (bySource[registration.referralSource] ??= {
      registrations: 0,
      accepted: 0,
      checkedIn: 0,
    })
    source.registrations++
    if (registration.status === 'accepted') source.accepted++
    if (hasCheckedIn(registration)) source.checkedIn++
  }

  const capacity = event.maxGuests
  const admissionPrice = event.admissionPrice
  const cost = event.cost === null ? null : Number(event.cost)
  const actualRevenue = event.actualRevenue === null ? null : Number(event.actualRevenue)
  // A price that was never set means the event is free, as the Analytics tab has it.
  const fee = admissionPrice ?? 0
  const expectedRevenue = cents(fee * accepted.length)

  const listedGuests = newest(invitations)
  const listedRegistrations = newest(registrations)

  return {
    asOf: minute(now),

    event: {
      title: event.title,
      description: event.description,
      eventType: event.eventType,
      location: event.location,
      startsAt: minute(event.startsAt),
      endsAt: minuteOrNull(event.endsAt),
      createdAt: minute(event.createdAt),
      phase: ended ? 'ended' : started ? 'in progress' : 'upcoming',
      daysUntilStart: started
        ? null
        : oneDecimal((event.startsAt.getTime() - now.getTime()) / DAY_MS),
      daysSinceCreated: oneDecimal((now.getTime() - event.createdAt.getTime()) / DAY_MS),
      isPublic: event.isPublic,
      registrationEnabled: event.rsvpEnabled,
      takesRegistrationsNow: event.isPublic && event.rsvpEnabled && !ended,
      hasImage: event.imageUrl !== null,
      capacity,
      admissionPrice,
    },

    guests: {
      total: invitations.length,
      accepted: accepted.length,
      pending: pending.length,
      declined: declined.length,
      invitationEmailsSent: emailed.length,
      addedByAcceptedRegistration: invitations.filter(viaRegistration).length,
      checkedIn: checkedIn.length,
      spotsLeft: capacity === null ? null : Math.max(0, capacity - accepted.length),
      answeredPercentage: percentage(accepted.length + declined.length, invitations.length),
      acceptedPercentage: percentage(accepted.length, invitations.length),
      capacityUsedPercentage: percentage(accepted.length, capacity),
      checkInPercentage: percentage(checkedIn.length, accepted.length),
      notListed: listedGuests.omitted,
      list: listedGuests.rows.map((invitation) => ({
        status: invitation.status,
        addedAt: minute(invitation.createdAt),
        emailSentAt: minuteOrNull(invitation.emailSentAt),
        answeredAt: minuteOrNull(invitation.respondedAt),
        checkedInAt: minuteOrNull(invitation.checkedInAt),
        viaRegistration: viaRegistration(invitation),
      })),
    },

    registrations: {
      total: registrations.length,
      open: registrations.filter(({ status }) => status === 'open').length,
      accepted: registrations.filter(({ status }) => status === 'accepted').length,
      declined: registrations.filter(({ status }) => status === 'declined').length,
      bySource,
      notListed: listedRegistrations.omitted,
      list: listedRegistrations.rows.map((registration) => ({
        status: registration.status,
        registeredAt: minute(registration.createdAt),
        source: registration.referralSource,
        sourceInTheirWords: registration.referralOther,
        checkedIn: hasCheckedIn(registration),
      })),
    },

    financials: {
      admissionPrice,
      maximumRevenue: capacity === null ? null : cents(fee * capacity),
      expectedRevenue,
      actualRevenue,
      cost,
      expectedProfit: cost === null ? null : cents(expectedRevenue - cost),
      actualProfit: cost === null || actualRevenue === null ? null : cents(actualRevenue - cost),
    },
  }
}

export type EventInsightsData = ReturnType<typeof buildEventInsightsData>

/** The data of one of the host's own events. Someone else's event is refused. */
export async function getEventInsightsData(
  eventId: string,
  hostId: string,
): Promise<EventInsightsData> {
  // Verify that the signed-in user owns this event.
  const event = await eventsService.getEventForHost(eventId, hostId)

  const [registrations, invitations] = await Promise.all([
    registrationsService.listRegistrations(eventId, hostId),
    invitationsRepo.findInvitationsByEventId(eventId),
  ])

  return buildEventInsightsData(event, invitations, registrations)
}
