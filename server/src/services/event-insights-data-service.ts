import * as eventsService from './events-service.js'
import * as registrationsService from './registrations-service.js'
import * as invitationsRepo from '../db/invitations-repo.js'

export async function getEventInsightsData(eventId: string, hostId: string) {
  // Verify that the signed-in user owns this event.
  const event = await eventsService.getEventForHost(eventId, hostId)

  // Gather registrations and invitations.
  const [registrations, invitations] = await Promise.all([
    registrationsService.listRegistrations(eventId, hostId),
    invitationsRepo.findInvitationsByEventId(eventId),
  ])

  // Registration status counts.
  const acceptedRegistrations = registrations.filter(
    (registration) => registration.status === 'accepted',
  ).length

  const pendingRegistrations = registrations.filter(
    (registration) => registration.status === 'open',
  ).length

  const declinedRegistrations = registrations.filter(
    (registration) => registration.status === 'declined',
  ).length

  // Invitations are the source of truth for accepted guests and check-ins.
  const acceptedGuests = invitations.filter((invitation) => invitation.status === 'accepted')

  const checkedInGuests = acceptedGuests.filter(
    (invitation) => invitation.checkedInAt !== null,
  ).length

  // Promotional source counts. Unknown sources are intentionally omitted.
  const promotionalSources = {
    email: 0,
    socialMedia: 0,
    referral: 0,
    other: 0,
  }

  for (const registration of registrations) {
    switch (registration.referralSource) {
      case 'Email':
        promotionalSources.email++
        break
      case 'Social Media':
        promotionalSources.socialMedia++
        break
      case 'Referral':
        promotionalSources.referral++
        break
      case 'Other':
        promotionalSources.other++
        break
    }
  }

  const fee = event.admissionPrice ?? 0
  const capacity = event.maxGuests

  return {
    event: {
      title: event.title,
      eventType: event.eventType,
      startsAt: event.startsAt.toISOString(),
      capacity,
      admissionPrice: fee,
    },

    registrations: {
      total: registrations.length,
      accepted: acceptedRegistrations,
      pending: pendingRegistrations,
      declined: declinedRegistrations,
    },

    attendance: {
      acceptedGuests: acceptedGuests.length,
      checkedIn: checkedInGuests,

      capacityUsedPercentage:
        capacity !== null && capacity > 0
          ? Number(((acceptedGuests.length / capacity) * 100).toFixed(1))
          : null,

      checkInPercentage:
        acceptedGuests.length > 0
          ? Number(((checkedInGuests / acceptedGuests.length) * 100).toFixed(1))
          : null,
    },

    financials: {
      maximumRevenue: capacity !== null ? fee * capacity : null,

      expectedRevenue: fee * acceptedGuests.length,

      actualRevenue: event.actualRevenue === null ? null : Number(event.actualRevenue),

      cost: event.cost === null ? null : Number(event.cost),
    },

    promotionalSources,
  }
}
