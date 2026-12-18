import { parseArgs } from 'node:util'
import { and, count, eq, inArray, notInArray } from 'drizzle-orm'
import { MAX_TEMPLATES_PER_HOST } from '../mail/email-template.js'
import { buildDemoData, demoIds } from './demo-data.js'
import { db, pool } from './index.js'
import { emailTemplates, events, invitations, registrations, users } from './schema.js'

// Puts the demo data (demo-data.ts) in the database of DATABASE_URL, or takes it out again:
//
//   npm run db:seed-demo -- --host you@example.com          shows what it would do
//   npm run db:seed-demo -- --host you@example.com --yes    does it
//   npm run db:seed-demo -- --remove --yes                  removes the demo data
//
// It writes to the database directly, so no emails are sent. Running it again replaces the demo
// data, with new dates. Only rows with the ids of the demo data are ever deleted, along with
// what belongs to them: an RSVP of a real user to a demo event goes when that event does.

/** Thrown to roll the transaction back at the end of a run without --yes. */
class DryRun extends Error {}

/** Rows in groups small enough for one insert: a statement takes at most 65535 values. */
function batches<T>(rows: T[], size = 1000): T[][] {
  const groups: T[][] = []
  for (let i = 0; i < rows.length; i += size) groups.push(rows.slice(i, i + size))
  return groups
}

async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      host: { type: 'string' },
      remove: { type: 'boolean', default: false },
      yes: { type: 'boolean', default: false },
    },
  })
  const hostEmail = args.host?.trim().toLowerCase()
  if (!args.remove && !hostEmail) {
    throw new Error('Pass --host <email of an account that has logged in>, or --remove')
  }

  const { rows } = await pool.query<{ database: string; total: number }>(
    'select current_database() as database, (select count(*)::int from users) as total',
  )
  // pg's own reading of DATABASE_URL, without the password.
  const client = await pool.connect()
  console.log(
    `Database "${rows[0]!.database}" at ${client.host}:${client.port} (${rows[0]!.total} users)`,
  )
  client.release()

  const ids = demoIds()
  try {
    await db.transaction(async (tx) => {
      const [realRsvps] = await tx
        .select({ total: count() })
        .from(registrations)
        .where(
          and(
            inArray(registrations.eventId, ids.events),
            notInArray(registrations.userId, ids.users),
          ),
        )
      // Their registrations and invitations go with them (on delete cascade).
      const oldEvents = await tx
        .delete(events)
        .where(inArray(events.id, ids.events))
        .returning({ id: events.id })
      await tx.delete(emailTemplates).where(inArray(emailTemplates.id, ids.emailTemplates))
      await tx.delete(users).where(inArray(users.id, ids.users))
      console.log(`Removed: ${oldEvents.length} demo events and everything that belongs to them`)
      if (realRsvps!.total > 0) {
        console.log(`  including ${realRsvps!.total} RSVP(s) of real users to those events`)
      }

      if (!args.remove) {
        const [host] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, hostEmail!))
        if (!host) throw new Error(`No user with the email ${hostEmail}: log in to the app first`)

        const data = buildDemoData(host.id, new Date())
        const [own] = await tx
          .select({ total: count() })
          .from(emailTemplates)
          .where(eq(emailTemplates.userId, host.id))
        if (own!.total + data.emailTemplates.length > MAX_TEMPLATES_PER_HOST) {
          throw new Error(
            `${hostEmail} has ${own!.total} email templates: ${data.emailTemplates.length} more would pass the limit of ${MAX_TEMPLATES_PER_HOST}`,
          )
        }

        await tx.insert(users).values(data.users)
        await tx.insert(emailTemplates).values(data.emailTemplates)
        await tx.insert(events).values(data.events)
        for (const rows of batches(data.registrations)) await tx.insert(registrations).values(rows)
        for (const rows of batches(data.invitations)) await tx.insert(invitations).values(rows)

        const hosted = data.events.filter((event) => event.hostId === host.id).length
        console.log(
          `Created: ${data.events.length} public events (${hosted} hosted by ${hostEmail}), ` +
            `${data.registrations.length} RSVPs, ${data.invitations.length} guests, ` +
            `${data.emailTemplates.length} email templates, ${data.users.length} demo users`,
        )
      }

      if (!args.yes) throw new DryRun()
    })
    console.log('Done.')
  } catch (err) {
    if (!(err instanceof DryRun)) throw err
    console.log('Dry run: all of it was rolled back. Add --yes to do it.')
  }
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error && !err.cause ? err.message : err)
    process.exitCode = 1
  })
  .finally(() => pool.end())
