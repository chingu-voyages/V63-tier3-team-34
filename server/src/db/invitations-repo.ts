import { and, asc, count, eq, gte, inArray, isNotNull, ne } from 'drizzle-orm'
import { db, type Database } from './index.js'
import {
  events,
  invitations,
  users,
  type Event,
  type Invitation,
  type NewInvitation,
} from './schema.js'

export type NewGuest = Pick<NewInvitation, 'email' | 'firstName' | 'lastName' | 'phone'>

export interface InvitationWithEvent {
  invitation: Invitation
  event: Event
}

/** What a guest's answer may change. `checkedInAt` only to clear it, for an answer that is no longer yes. */
export type InvitationAnswer = Pick<Invitation, 'status' | 'respondedAt'> &
  Partial<Pick<Invitation, 'firstName' | 'lastName' | 'phone' | 'checkedInAt'>>

/** What `answerInvitationByToken` shows its `decide` callback. */
export interface InvitationState extends InvitationWithEvent {
  /** How many of the event's other guests have accepted. */
  otherAcceptedCount: number
}

/**
 * Invites the guests who are not invited to the event yet and returns only those.
 *
 * A guest whose email is that of a user gets the invitation in that account straight away
 * (`userId`). Both emails are lower-cased, and a user's is verified by their login provider.
 * Someone who creates their account later gets theirs then (users-repo.ts). Nothing else sets
 * `userId`: an invitation is never in the account of a user with another email.
 *
 * `templateId` is kept on each invitation, so that emailing a guest again sends the same email.
 */
export async function createInvitations(
  eventId: string,
  guests: NewGuest[],
  // The host's template these guests are emailed with; null for the built-in email.
  templateId: string | null = null,
): Promise<Invitation[]> {
  if (guests.length === 0) return []
  const accounts = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(
      inArray(
        users.email,
        guests.map((guest) => guest.email),
      ),
    )
  const userIdByEmail = new Map(accounts.map((account) => [account.email, account.id]))

  return db
    .insert(invitations)
    .values(
      guests.map((guest) => ({
        ...guest,
        eventId,
        templateId,
        userId: userIdByEmail.get(guest.email) ?? null,
      })),
    )
    .onConflictDoNothing({ target: [invitations.eventId, invitations.email] })
    .returning()
}

export async function findInvitationsByEventId(eventId: string): Promise<Invitation[]> {
  return db
    .select()
    .from(invitations)
    .where(eq(invitations.eventId, eventId))
    .orderBy(asc(invitations.createdAt), asc(invitations.email))
}

/**
 * The profile pictures of the guests who have an account, by user id. A guest without an
 * account, or whose account has no picture, is not in it.
 */
export async function findGuestAvatarUrls(guests: Invitation[]): Promise<Map<string, string>> {
  const userIds = guests.flatMap((guest) => (guest.userId ? [guest.userId] : []))
  if (userIds.length === 0) return new Map()
  const rows = await db
    .select({ id: users.id, avatarUrl: users.avatarUrl })
    .from(users)
    .where(and(inArray(users.id, userIds), isNotNull(users.avatarUrl)))
  return new Map(rows.map((row) => [row.id, row.avatarUrl!]))
}

/** What `acceptAsGuest` shows its `check` callback. */
export interface GuestSpotState {
  event: Event
  /** The invitation this guest already has to the event, if any. */
  invitation: Invitation | undefined
  /** How many of the event's other guests have accepted. */
  otherAcceptedCount: number
}

/**
 * Puts someone on the event's guest list as going, without an invitation to answer. An
 * invitation they already have becomes accepted and keeps the name it has. `check` is given the
 * current state first and throws to refuse; like a guest's answer, it runs while the event is
 * locked, so the last free spot cannot be taken twice.
 *
 * Pass `executor` to make this part of a transaction that is already open; `check` throwing then
 * rolls that whole transaction back.
 *
 * Returns undefined when the event does not exist.
 */
export async function acceptAsGuest(
  eventId: string,
  guest: NewGuest & Pick<NewInvitation, 'userId'>,
  check: (state: GuestSpotState) => void,
  executor: Pick<Database, 'transaction'> = db,
): Promise<Invitation | undefined> {
  return executor.transaction(async (tx) => {
    const [event] = await tx
      .select()
      .from(events)
      .where(eq(events.id, eventId))
      .for('no key update')
    if (!event) return undefined

    const [existing] = await tx
      .select()
      .from(invitations)
      .where(and(eq(invitations.eventId, eventId), eq(invitations.email, guest.email)))
      .limit(1)
    const [others] = await tx
      .select({ accepted: count() })
      .from(invitations)
      .where(
        and(
          eq(invitations.eventId, eventId),
          eq(invitations.status, 'accepted'),
          existing ? ne(invitations.id, existing.id) : undefined,
        ),
      )
    check({ event, invitation: existing, otherAcceptedCount: others?.accepted ?? 0 })

    const answer = { status: 'accepted' as const, respondedAt: new Date() }
    if (existing) {
      const [updated] = await tx
        .update(invitations)
        .set({
          ...answer,
          firstName: existing.firstName ?? guest.firstName,
          lastName: existing.lastName ?? guest.lastName,
        })
        .where(eq(invitations.id, existing.id))
        .returning()
      return updated
    }
    const [created] = await tx
      .insert(invitations)
      .values({ ...guest, eventId, ...answer })
      .returning()
    return created
  })
}

/**
 * The invitation to the event that is in the user's account, if any: the one for their email
 * (`createInvitations`). There is at most one, as an event invites an email once.
 */
export async function findInvitationByEventAndUser(
  eventId: string,
  userId: string,
): Promise<Invitation | undefined> {
  const [invitation] = await db
    .select()
    .from(invitations)
    .where(and(eq(invitations.eventId, eventId), eq(invitations.userId, userId)))
    .limit(1)
  return invitation
}

export async function findInvitationById(
  eventId: string,
  id: string,
): Promise<Invitation | undefined> {
  const [invitation] = await db
    .select()
    .from(invitations)
    .where(and(eq(invitations.id, id), eq(invitations.eventId, eventId)))
    .limit(1)
  return invitation
}

/** Records that these invitations were emailed at `sentAt`, and returns them as they are now. */
export async function markInvitationsEmailed(ids: string[], sentAt: Date): Promise<Invitation[]> {
  if (ids.length === 0) return []
  return db
    .update(invitations)
    .set({ emailSentAt: sentAt })
    .where(inArray(invitations.id, ids))
    .returning()
}

/**
 * Checks a guest in at `checkedInAt`, or out again with null, and returns the invitation as it
 * is now. Only a guest who accepted is checked in: undefined when the event has no invitation
 * with that id, or when it is to be checked in and its guest has not accepted.
 */
export async function setInvitationCheckedIn(
  eventId: string,
  id: string,
  checkedInAt: Date | null,
): Promise<Invitation | undefined> {
  const [updated] = await db
    .update(invitations)
    .set({ checkedInAt })
    .where(
      and(
        eq(invitations.id, id),
        eq(invitations.eventId, eventId),
        checkedInAt ? eq(invitations.status, 'accepted') : undefined,
      ),
    )
    .returning()
  return updated
}

/**
 * How many guests of the host's events were emailed since `since`. A guest who was emailed
 * twice counts once, and one who was uninvited since does not count.
 */
export async function countInvitationsEmailedSince(hostId: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ emailed: count() })
    .from(invitations)
    .innerJoin(events, eq(invitations.eventId, events.id))
    .where(and(eq(events.hostId, hostId), gte(invitations.emailSentAt, since)))
  return row?.emailed ?? 0
}

export async function deleteInvitation(eventId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(invitations)
    .where(and(eq(invitations.id, id), eq(invitations.eventId, eventId)))
    .returning({ id: invitations.id })
  return deleted.length > 0
}

export async function findInvitationByToken(
  token: string,
): Promise<InvitationWithEvent | undefined> {
  const [row] = await db
    .select({ invitation: invitations, event: events })
    .from(invitations)
    .innerJoin(events, eq(invitations.eventId, events.id))
    .where(eq(invitations.token, token))
    .limit(1)
  return row
}

/**
 * Stores a guest's answer. `decide` is given the current state and returns what to change, or
 * throws to refuse. It runs while the event is locked, so two guests answering at the same moment
 * are handled one after the other and cannot both take the last free spot.
 *
 * Returns undefined when no invitation has the token.
 */
export async function answerInvitationByToken(
  token: string,
  decide: (state: InvitationState) => InvitationAnswer,
): Promise<InvitationWithEvent | undefined> {
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ eventId: invitations.eventId })
      .from(invitations)
      .where(eq(invitations.token, token))
      .limit(1)
    if (!found) return undefined

    // The lock. "No key update" still lets the host invite more guests in the meantime.
    const [event] = await tx
      .select()
      .from(events)
      .where(eq(events.id, found.eventId))
      .for('no key update')
    // Read the invitation only now: it may have changed or been removed while waiting.
    const [invitation] = await tx
      .select()
      .from(invitations)
      .where(eq(invitations.token, token))
      .limit(1)
    if (!event || !invitation) return undefined

    const [others] = await tx
      .select({ accepted: count() })
      .from(invitations)
      .where(
        and(
          eq(invitations.eventId, event.id),
          eq(invitations.status, 'accepted'),
          ne(invitations.id, invitation.id),
        ),
      )

    const answer = decide({ invitation, event, otherAcceptedCount: others?.accepted ?? 0 })
    const [updated] = await tx
      .update(invitations)
      .set(answer)
      .where(eq(invitations.id, invitation.id))
      .returning()
    return { invitation: updated!, event }
  })
}
