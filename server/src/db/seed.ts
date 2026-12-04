import { eq, isNull } from 'drizzle-orm'
import { db } from './index.js'
import { buildSampleEvents } from './sample-events.js'
import { events, invitations, users } from './schema.js'

// Sample data for development, switched on by `config.seedSampleData`. Every event belongs to a
// host and login is by GitHub only, so there is no demo account to put the samples under:
// instead each user who has no events of their own is given a copy.

/**
 * Gives the user the sample events and their guests, unless the user already hosts an event.
 * Returns how many events were created.
 */
export async function seedSampleEventsFor(userId: string, now = new Date()): Promise<number> {
  return db.transaction(async (tx) => {
    // Locks the user, so the server starting and the user logging in at the same moment cannot
    // both find no events and seed twice.
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for('no key update')
    if (!user) return 0

    const [existing] = await tx
      .select({ id: events.id })
      .from(events)
      .where(eq(events.hostId, userId))
      .limit(1)
    if (existing) return 0

    const samples = buildSampleEvents(now)
    const created = await tx
      .insert(events)
      .values(samples.map(({ guests: _guests, ...event }) => ({ ...event, hostId: userId })))
      .returning({ id: events.id, title: events.title })

    // Matched by title (unique among the samples) rather than by position in the result.
    const idByTitle = new Map(created.map((event) => [event.title, event.id]))
    const guests = samples.flatMap((sample) =>
      sample.guests.map((guest) => ({ ...guest, eventId: idByTitle.get(sample.title)! })),
    )
    if (guests.length > 0) await tx.insert(invitations).values(guests)

    return created.length
  })
}

/** Run when the server starts. Returns how many users were given the sample events. */
export async function seedUsersWithoutEvents(): Promise<number> {
  const withoutEvents = await db
    .select({ id: users.id })
    .from(users)
    .leftJoin(events, eq(events.hostId, users.id))
    .where(isNull(events.id))

  let seeded = 0
  for (const user of withoutEvents) {
    if ((await seedSampleEventsFor(user.id)) > 0) seeded += 1
  }
  return seeded
}
