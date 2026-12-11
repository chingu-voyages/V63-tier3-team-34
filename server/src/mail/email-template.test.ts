import { describe, expect, it } from 'vitest'
import { config } from '../config.js'
import { createEmailTemplateSchema } from '../schemas/email-templates-schema.js'
import { DEFAULT_INVITATION_TEMPLATE } from './email-template.js'
import { buildInvitationEmail } from './invitation-email.js'

describe('the default template', () => {
  it('can be saved as it is: only placeholders that exist, within the limits', () => {
    const saved = createEmailTemplateSchema.safeParse({
      name: 'My template',
      ...DEFAULT_INVITATION_TEMPLATE,
    })
    expect(saved.success).toBe(true)
  })

  it('opens with the picture the client serves, then greets the guest by name', () => {
    const email = buildInvitationEmail({
      invitation: { email: 'grace@example.com', firstName: 'Grace', token: 'token' },
      event: { title: 'Kickoff', location: null, startsAt: new Date('2026-12-01T18:00:00Z') },
      host: { firstName: 'Ada', lastName: 'Lovelace' },
      template: DEFAULT_INVITATION_TEMPLATE,
    })
    expect(email.subject).toBe("Grace, you're invited to Kickoff")
    expect(email.html).toContain(`<img src="${config.clientOrigin}/images.jpg"`)
    expect(email.html).toMatch(/<h1 [^>]*>You&#39;re invited, Grace!<\/h1>/)
    expect(email.html).toContain('<strong>Kickoff</strong> on Tuesday, December 1, 2026')
  })
})
