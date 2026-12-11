import { describe, expect, it } from 'vitest'
import { config } from '../config.js'
import { buildInvitationEmail, invitationLink, isTimeZone } from './invitation-email.js'

const invitation = {
  email: 'grace@example.com',
  firstName: 'Grace',
  token: 'N-BmF19VFtFEA6IPMJqotw',
}
const event = {
  title: 'Kickoff',
  location: 'Room 4, Main Street 1',
  startsAt: new Date('2026-12-01T18:00:00Z'),
}
const host = { firstName: 'Ada', lastName: 'Lovelace' }
const link = `${config.clientOrigin}/rsvp/N-BmF19VFtFEA6IPMJqotw`

describe('the invitation email', () => {
  it('says who invites the guest to what, when and where, and carries their link', () => {
    const email = buildInvitationEmail({ invitation, event, host })
    expect(email.to).toBe('grace@example.com')
    expect(email.subject).toBe('Ada Lovelace invited you to Kickoff')
    expect(email.text).toBe(
      [
        'Hi Grace,',
        '',
        'Ada Lovelace invited you to Kickoff.',
        '',
        'When: Tuesday, December 1, 2026 at 6:00 PM UTC',
        'Where: Room 4, Main Street 1',
        '',
        'Let them know if you are coming:',
        link,
        '',
        'This link is yours alone: anyone who has it can answer for you.',
      ].join('\n'),
    )
    expect(email.html).toContain(`<a href="${link}"`)
    expect(email.html).toContain('<strong>Kickoff</strong>')
    expect(email.html).toContain('Tuesday, December 1, 2026 at 6:00 PM UTC')
  })

  it('shows the date in the time zone it is given, with the name of the zone', () => {
    const email = buildInvitationEmail({ invitation, event, host, timeZone: 'Asia/Tokyo' })
    expect(email.text).toContain('When: Wednesday, December 2, 2026 at 3:00 AM GMT+9')
  })

  it('leaves out what it does not know', () => {
    const email = buildInvitationEmail({
      invitation: { ...invitation, firstName: null },
      event: { ...event, location: null },
      host: { firstName: 'ada-l', lastName: '' },
    })
    expect(email.subject).toBe('ada-l invited you to Kickoff')
    expect(email.text.startsWith('Hi,\n')).toBe(true)
    expect(email.text).not.toContain('Where:')
    expect(email.html).not.toContain('Where')
  })

  it('shows text typed by the host as text, not as HTML', () => {
    const email = buildInvitationEmail({
      invitation: { ...invitation, firstName: '<b>G</b>' },
      event: {
        ...event,
        title: '<script>alert(1)</script> & "friends"',
        location: '<img src=x onerror=alert(1)>',
      },
      host: { firstName: '<i>Ada</i>', lastName: "O'Neil" },
    })
    expect(email.html).not.toMatch(/<script|<img|<i>|<b>/)
    expect(email.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;friends&quot;')
    expect(email.html).toContain('&lt;i&gt;Ada&lt;/i&gt; O&#39;Neil')
    // The plain text needs no escaping.
    expect(email.text).toContain('<script>alert(1)</script> & "friends"')
  })

  it('keeps the subject on one line', () => {
    const email = buildInvitationEmail({
      invitation,
      event: { ...event, title: 'Kickoff\r\nBcc: everyone@example.com' },
      host: { firstName: 'Ada\n', lastName: '\tLovelace' },
    })
    expect(email.subject).toBe('Ada Lovelace invited you to Kickoff Bcc: everyone@example.com')
  })

  it('builds the link from the address of the client', () => {
    expect(invitationLink('a b/c')).toBe(`${config.clientOrigin}/rsvp/a%20b%2Fc`)
  })
})

describe('isTimeZone', () => {
  it.each(['UTC', 'America/New_York', 'Europe/Paris'])('accepts %s', (zone) => {
    expect(isTimeZone(zone)).toBe(true)
  })

  it.each(['', 'Mars/Olympus', 'not a zone'])('refuses "%s"', (zone) => {
    expect(isTimeZone(zone)).toBe(false)
  })
})
