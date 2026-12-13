import { and, asc, eq } from 'drizzle-orm'
import { db } from './index.js'
import {
  eventAttendees,
  registrations,
  users,
  type NewRegistration,
  type RegistrationStatus,
} from './schema.js'

/** Creates a registration for a user and event. */
export async function createRegistration(data: NewRegistration) {
  const [registration] = await db.insert(registrations).values(data).returning()

  return registration!
}

/** Finds whether a particular user has already registered for an event. */
export async function findRegistrationByEventAndUser(eventId: string, userId: string) {
  const [registration] = await db
    .select()
    .from(registrations)
    .where(and(eq(registrations.eventId, eventId), eq(registrations.userId, userId)))
    .limit(1)

  return registration
}

/** Returns registrations with the user's name and email for the organizer. */
export async function findRegistrationsByEventId(eventId: string) {
  return db
    .select({
      id: registrations.id,
      eventId: registrations.eventId,
      userId: registrations.userId,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      referralSource: registrations.referralSource,
      referralOther: registrations.referralOther,
      status: registrations.status,
      createdAt: registrations.createdAt,
    })
    .from(registrations)
    .innerJoin(users, eq(registrations.userId, users.id))
    .where(and(eq(registrations.eventId, eventId), eq(registrations.status, 'open')))
    .orderBy(asc(registrations.createdAt))
}

/** Finds one registration belonging to a specific event. */
export async function findRegistrationById(eventId: string, registrationId: string) {
  const [registration] = await db
    .select()
    .from(registrations)
    .where(and(eq(registrations.id, registrationId), eq(registrations.eventId, eventId)))
    .limit(1)

  return registration
}

/** Changes a registration's approval status and adds accepted users to the attendee list. */
export async function updateRegistrationStatus(
  eventId: string,
  registrationId: string,
  status: RegistrationStatus,
) {
  return db.transaction(async (tx) => {
    const [registration] = await tx
      .update(registrations)
      .set({ status })
      .where(
        and(
          eq(registrations.id, registrationId),
          eq(registrations.eventId, eventId),
          eq(registrations.status, 'open'),
        ),
      )
      .returning()

    if (!registration) return undefined

    // Only approved registrations become attendees.
    if (status === 'accepted') {
      await tx
        .insert(eventAttendees)
        .values({
          eventId: registration.eventId,
          userId: registration.userId,
        })
        .onConflictDoNothing()
    }

    return registration
  })
}
