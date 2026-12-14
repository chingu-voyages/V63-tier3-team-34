import { randomBytes } from 'node:crypto'
import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'

/** 22 URL-safe characters that cannot be guessed. Used for links that work without a login. */
export const generateToken = (): string => randomBytes(16).toString('base64url')

// Another provider is a new entry here, in config.ts and in auth/oauth-providers.ts.
export const oauthProviders = ['github', 'google'] as const
export type OAuthProvider = (typeof oauthProviders)[number]

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  // Lower-cased and verified by the login provider, so it can be matched against invitation emails.
  email: text('email').notNull().unique(),
  firstName: text('first_name').notNull(),
  // '' when the provider only knows a single name (common on GitHub).
  lastName: text('last_name').notNull().default(''),
  avatarUrl: text('avatar_url'),
  // Whether the user has been given their first email template (db/email-templates-repo.ts).
  // It happens once: a user who deletes that template is not given it again.
  defaultTemplateGiven: boolean('default_template_given').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

/** One row per provider login. A user who signs in with two providers has two rows. */
export const oauthAccounts = pgTable(
  'oauth_accounts',
  {
    provider: text('provider', { enum: oauthProviders }).notNull(),
    // The provider's own id for the account; unlike the email, it never changes.
    providerAccountId: text('provider_account_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.provider, table.providerAccountId] })],
)

export const sessions = pgTable('sessions', {
  // SHA-256 of the token in the session cookie, so a leaked table cannot be used to log in.
  id: text('id').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const events = pgTable('events', {
  id: uuid('id').primaryKey().defaultRandom(),
  shareToken: text('share_token').notNull().unique().$defaultFn(generateToken),
  // The user who created the event. Null for events created before logins existed.
  hostId: uuid('host_id').references(() => users.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description'),
  location: text('location'),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  eventType: text('event_type'),
  // The URL of the event's picture: an uploaded image (services/uploads-service.ts) or a link to
  // one hosted elsewhere. The image file itself is never in the database.
  imageUrl: text('image_url'),
  maxGuests: integer('max_guests'),
  admissionPrice: numeric('admission_price', { precision: 10, scale: 2, mode: 'number' }),
  cost: numeric('cost', { precision: 10, scale: 2 }),
  actualRevenue: numeric('actual_revenue', { precision: 10, scale: 2 }),
  isPublic: boolean('is_public').notNull().default(false),
  rsvpEnabled: boolean('rsvp_enabled').notNull().default(true),
  // True for the sample events the development seed gives a user (db/seed.ts). They belong to
  // the user like any other event, but the user did not create them, and "my events" leaves
  // them out. Only the seed sets this.
  isSample: boolean('is_sample').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

export const invitationStatuses = ['pending', 'accepted', 'declined'] as const
export type InvitationStatus = (typeof invitationStatuses)[number]

/**
 * One guest invited to one event. A guest is known by email only and needs no account: whoever
 * holds the token (the guest's personal link) can see the event and answer the invitation.
 */
export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    // Lower-cased, like users.email, so the two can be compared.
    email: text('email').notNull(),
    // Optional: filled in by the host when inviting or by the guest when answering.
    firstName: text('first_name'),
    lastName: text('last_name'),
    // Optional, like the names. Kept as it was typed: it is only shown to the host.
    phone: text('phone'),
    status: text('status', { enum: invitationStatuses }).notNull().default('pending'),
    token: text('token').notNull().unique().$defaultFn(generateToken),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    // The account of a guest who was signed in when they answered. Null for a guest who
    // answered without signing in, and for everyone who has not answered yet.
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    // When the invitation email last went out. Null when none was sent.
    emailSentAt: timestamp('email_sent_at', { withTimezone: true }),
    // When the host checked the guest in at the event. Null for a guest who is not checked in;
    // only a guest who accepted can be, and it is cleared when they change their answer.
    checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
    // The host's template the guest is emailed with, picked when inviting. Null for the
    // built-in email, also once the template has been deleted.
    templateId: uuid('template_id').references(() => emailTemplates.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // A guest is invited to an event at most once. Also serves lookups by event.
  (table) => [unique('invitations_event_id_email_unique').on(table.eventId, table.email)],
)

export const registrationStatuses = ['open', 'accepted', 'declined'] as const
export type RegistrationStatus = (typeof registrationStatuses)[number]

export const referralSources = ['Email', 'Social Media', 'Referral', 'Other'] as const
export type ReferralSource = (typeof referralSources)[number]

export const registrations = pgTable(
  'registrations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    referralSource: text('referral_source').notNull().default('Unknown'),
    referralOther: text('referral_other'),
    status: text('status', { enum: registrationStatuses }).notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [unique('registrations_event_id_user_id_unique').on(table.eventId, table.userId)],
)

/**
 * An invitation email a host has written for their guests. A host can have several and picks
 * one when inviting; guests invited without one get the built-in email
 * (mail/invitation-email.ts). The subject and the body may hold placeholders such as {{name}}
 * (mail/email-template.ts); the body is Markdown.
 */
export const emailTemplates = pgTable(
  'email_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // What the host calls it, to tell their templates apart. Guests never see it.
    name: text('name').notNull(),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index('email_templates_user_id_idx').on(table.userId)],
)

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type Event = typeof events.$inferSelect
export type NewEvent = typeof events.$inferInsert
export type Invitation = typeof invitations.$inferSelect
export type NewInvitation = typeof invitations.$inferInsert
export type Registration = typeof registrations.$inferSelect
export type NewRegistration = typeof registrations.$inferInsert
export type EmailTemplate = typeof emailTemplates.$inferSelect
