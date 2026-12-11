import { and, asc, eq } from 'drizzle-orm'
import { db } from './index.js'
import { acceptAsGuest, type GuestSpotState } from './invitations-repo.js'
import { registrations, users, type NewRegistration, type Registration } from './schema.js'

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
    .where(eq(registrations.eventId, eventId))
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

/**
 * Declines a registration that is still open. Returns undefined when there is no open
 * registration with that id: it does not exist, or it was reviewed already.
 */
export async function declineOpenRegistration(eventId: string, registrationId: string) {
  const [registration] = await db
    .update(registrations)
    .set({ status: 'declined' })
    .where(
      and(
        eq(registrations.id, registrationId),
        eq(registrations.eventId, eventId),
        eq(registrations.status, 'open'),
      ),
    )
    .returning()

  return registration
}

/** What `acceptRegistration` shows its `check` callback. */
export interface AcceptRegistrationState extends GuestSpotState {
  registration: Registration
}

/**
 * Accepts a registration and puts its user on the event's guest list as going, in one
 * transaction: an invitation they already have becomes accepted, otherwise one is created.
 * `check` is given the current state first and throws to refuse, which changes nothing. It runs
 * while the event is locked, so the last free spot cannot be taken twice.
 *
 * Returns undefined when the registration or its event does not exist.
 */
export async function acceptRegistration(
  eventId: string,
  registrationId: string,
  check: (state: AcceptRegistrationState) => void,
): Promise<Registration | undefined> {
  return db.transaction(async (tx) => {
    // Locked, so a decline on its way at the same moment waits and then finds it reviewed.
    const [row] = await tx
      .select({ registration: registrations, user: users })
      .from(registrations)
      .innerJoin(users, eq(registrations.userId, users.id))
      .where(and(eq(registrations.id, registrationId), eq(registrations.eventId, eventId)))
      .limit(1)
      .for('update', { of: registrations })
    if (!row) return undefined
    const { registration, user } = row

    const invitation = await acceptAsGuest(
      eventId,
      {
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName || null,
        userId: user.id,
      },
      (state) => check({ ...state, registration }),
      tx,
    )
    if (!invitation) return undefined

    const [accepted] = await tx
      .update(registrations)
      .set({ status: 'accepted' })
      .where(eq(registrations.id, registration.id))
      .returning()
    return accepted
  })
}
