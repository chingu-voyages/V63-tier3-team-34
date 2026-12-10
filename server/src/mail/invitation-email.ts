import { config } from '../config.js'
import type { Event, Invitation, User } from '../db/schema.js'
import type { MailMessage } from './mailer.js'

/** The guest's personal link: the page in the client where they answer the invitation. */
export const invitationLink = (token: string): string =>
  `${config.clientOrigin}/rsvp/${encodeURIComponent(token)}`

/** True for a time zone name that `Intl` knows, such as `America/New_York`. */
export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

const NARROW_NO_BREAK_SPACE = String.fromCharCode(0x202f)

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

/** On one line: a subject cannot have line breaks, and the names in it are typed by users. */
const oneLine = (value: string): string =>
  value
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * A date as a guest reads it, e.g. "Tuesday, December 1, 2026 at 6:00 PM EST". The server does
 * not know where the guest is, so the zone is always part of the text.
 */
function formatWhen(date: Date, timeZone: string): string {
  return (
    new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
      timeZoneName: 'short',
    })
      .format(date)
      // Intl puts a narrow no-break space before AM/PM, which some mail programs show as a box.
      .replaceAll(NARROW_NO_BREAK_SPACE, ' ')
  )
}

export interface InvitationEmail {
  invitation: Pick<Invitation, 'email' | 'firstName' | 'token'>
  event: Pick<Event, 'title' | 'location' | 'startsAt'>
  host: Pick<User, 'firstName' | 'lastName'>
  /** The zone to show the date in: the host's, sent by their browser. UTC when left out. */
  timeZone?: string
}

/**
 * The email that invites a guest. It only says who invites them to what, when and where, and
 * carries their link: the event's description and picture stay on the page behind the link,
 * so that the app cannot be used to mail any text to any address.
 */
export function buildInvitationEmail({
  invitation,
  event,
  host,
  timeZone = 'UTC',
}: InvitationEmail): MailMessage {
  const hostName = oneLine(`${host.firstName} ${host.lastName}`) || 'Someone'
  const title = oneLine(event.title)
  const location = event.location ? oneLine(event.location) : null
  const guestName = invitation.firstName ? oneLine(invitation.firstName) : null
  const when = formatWhen(event.startsAt, timeZone)
  const link = invitationLink(invitation.token)

  const greeting = guestName ? `Hi ${guestName},` : 'Hi,'
  const text = [
    greeting,
    '',
    `${hostName} invited you to ${title}.`,
    '',
    `When: ${when}`,
    ...(location ? [`Where: ${location}`] : []),
    '',
    'Let them know if you are coming:',
    link,
    '',
    'This link is yours alone: anyone who has it can answer for you.',
  ].join('\n')

  const row = (label: string, value: string): string =>
    `<tr><td style="padding:4px 16px 4px 0;color:#64748b;vertical-align:top">${label}</td>` +
    `<td style="padding:4px 0;color:#0f172a">${escapeHtml(value)}</td></tr>`
  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#0f172a;max-width:560px">',
    `<p>${escapeHtml(greeting)}</p>`,
    `<p><strong>${escapeHtml(hostName)}</strong> invited you to <strong>${escapeHtml(title)}</strong>.</p>`,
    '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:16px 0">',
    row('When', when),
    ...(location ? [row('Where', location)] : []),
    '</table>',
    `<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:bold">Answer the invitation</a></p>`,
    `<p style="font-size:13px;color:#64748b">Or open this link: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a><br>`,
    'This link is yours alone: anyone who has it can answer for you.</p>',
    '</div>',
  ].join('\n')

  return { to: invitation.email, subject: `${hostName} invited you to ${title}`, html, text }
}
