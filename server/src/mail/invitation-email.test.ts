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

describe('the invitation email with the host’s own template', () => {
  const template = {
    subject: 'Come along, {{name}}!',
    body: 'Dear {{ name }},\n\nIt would be **great** to see you.',
  }

  it('has the host’s subject and message in place of the greeting, with the guest’s name', () => {
    const email = buildInvitationEmail({ invitation, event, host, template })
    expect(email.subject).toBe('Come along, Grace!')
    expect(email.text).toBe(
      [
        'Dear Grace,',
        '',
        'It would be **great** to see you.',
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
    expect(email.html).toContain('>Dear Grace,</p>')
    expect(email.html).toContain('<strong>great</strong>')
    expect(email.html).not.toContain('Hi Grace')
  })

  it('always keeps who it is from, the event and the guest’s link', () => {
    const email = buildInvitationEmail({ invitation, event, host, template })
    expect(email.html).toContain(
      '<strong>Ada Lovelace</strong> invited you to <strong>Kickoff</strong>',
    )
    expect(email.html).toContain(`<a href="${link}"`)
    expect(email.html).toContain('This link is yours alone')
  })

  it('fills in the event and its date, in the host’s time zone', () => {
    const email = buildInvitationEmail({
      invitation,
      event,
      host,
      timeZone: 'America/New_York',
      template: { subject: '{{event}} on {{date}}', body: 'Join us at *{{event}}*, {{ date }}.' },
    })
    expect(email.subject).toBe('Kickoff on Tuesday, December 1, 2026 at 1:00 PM EST')
    expect(
      email.text.startsWith('Join us at *Kickoff*, Tuesday, December 1, 2026 at 1:00 PM EST.\n'),
    ).toBe(true)
    expect(email.html).toContain('<em>Kickoff</em>')
  })

  it('leaves the guest’s link out of a preview', () => {
    const email = buildInvitationEmail({ invitation, event, host, template, withoutLink: true })
    expect(email.html).not.toContain(link)
    expect(email.text).not.toContain(link)
    expect(email.html).toContain('Answer the invitation')
  })

  it('says "there" for a guest without a name', () => {
    const email = buildInvitationEmail({
      invitation: { ...invitation, firstName: null },
      event,
      host,
      template: { subject: 'Hi {{name}}', body: 'Hi {{name}},' },
    })
    expect(email.subject).toBe('Hi there')
    expect(email.text.startsWith('Hi there,\n')).toBe(true)
  })

  it('puts the guest’s name in as text, never as Markdown or HTML', () => {
    const email = buildInvitationEmail({
      invitation: { ...invitation, firstName: '<b>**Grace**</b> [x](https://evil.example)' },
      event,
      host,
      template: { subject: 'Hi {{name}}\nBcc: x', body: 'Hi {{name}},' },
    })
    expect(email.html).toContain('&lt;b&gt;**Grace**&lt;/b&gt; [x](https://evil.example)')
    expect(email.html).not.toContain('evil.example"')
    expect(email.subject).toBe('Hi <b>**Grace**</b> [x](https://evil.example) Bcc: x')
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
