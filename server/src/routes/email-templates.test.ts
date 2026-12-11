import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EmailTemplate, User } from '../db/schema.js'
import { DEFAULT_INVITATION_TEMPLATE } from '../mail/email-template.js'

vi.mock('../db/email-templates-repo.js', () => ({
  findEmailTemplates: vi.fn(),
  countEmailTemplates: vi.fn(),
  findEmailTemplate: vi.fn(),
  giveFirstEmailTemplate: vi.fn(),
  createEmailTemplate: vi.fn(),
  updateEmailTemplate: vi.fn(),
  deleteEmailTemplate: vi.fn(),
}))
// Whether the server has an AI provider. Tests switch it off to get a server without a key.
const ai = vi.hoisted(() => ({ configured: true }))
vi.mock('../ai/index.js', () => ({
  writer: { write: vi.fn() },
  get aiConfigured() {
    return ai.configured
  },
}))
vi.mock('../db/sessions-repo.js', () => ({
  findUserBySessionId: vi.fn(),
}))

const {
  findEmailTemplates,
  countEmailTemplates,
  giveFirstEmailTemplate,
  createEmailTemplate,
  updateEmailTemplate,
  deleteEmailTemplate,
} = await import('../db/email-templates-repo.js')
const { writer } = await import('../ai/index.js')
const { findUserBySessionId } = await import('../db/sessions-repo.js')
const { forgetAiDrafts, MAX_AI_DRAFTS_PER_HOUR } =
  await import('../services/email-templates-service.js')
const { app } = await import('../app.js')

const host: User = {
  id: '0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  avatarUrl: null,
  defaultTemplateGiven: false,
  createdAt: new Date('2026-11-01T00:00:00Z'),
  updatedAt: new Date('2026-11-01T00:00:00Z'),
}

const friends: EmailTemplate = {
  id: '5e0c1a52-9d1b-4c8e-8a3c-2f6c1f2b9e77',
  userId: host.id,
  name: 'Friends',
  subject: 'Come along, {{name}}!',
  body: 'Hi {{name}},\n\nIt would be **great** to see you.',
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-02T00:00:00Z'),
}
// As the API returns it: without the host's id.
const friendsJson = {
  id: friends.id,
  name: 'Friends',
  subject: friends.subject,
  body: friends.body,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
}

const url = '/api/email-templates'
const oneUrl = `${url}/${friends.id}`
const sessionCookie = 'session=test-token'

beforeEach(() => {
  vi.mocked(findEmailTemplates).mockReset().mockResolvedValue([])
  vi.mocked(countEmailTemplates).mockReset().mockResolvedValue(0)
  vi.mocked(giveFirstEmailTemplate).mockReset().mockResolvedValue(true)
  vi.mocked(createEmailTemplate)
    .mockReset()
    .mockImplementation(async (userId, fields) => ({ ...friends, ...fields, userId }))
  vi.mocked(updateEmailTemplate)
    .mockReset()
    .mockImplementation(async (_id, userId, fields) => ({ ...friends, ...fields, userId }))
  vi.mocked(deleteEmailTemplate).mockReset().mockResolvedValue(true)
  vi.mocked(findUserBySessionId).mockReset().mockResolvedValue(host)
  vi.mocked(writer.write).mockReset().mockResolvedValue('Hi {{name}},\n\nDo come!')
  ai.configured = true
  forgetAiDrafts()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the email template routes', () => {
  it.each([
    ['get', url],
    ['post', url],
    ['patch', oneUrl],
    ['delete', oneUrl],
    ['post', `${url}/preview`],
    ['post', `${url}/draft`],
  ] as const)('need a login: %s %s', async (method, path) => {
    const res = await request(app)[method](path).send({})
    expect(res.status).toBe(401)
  })
})

describe('GET /api/email-templates', () => {
  it('lists the host’s templates, and where a new one starts', async () => {
    vi.mocked(findEmailTemplates).mockResolvedValue([friends])
    const res = await request(app).get(url).set('Cookie', sessionCookie)
    expect(res.status).toBe(200)
    expect(findEmailTemplates).toHaveBeenCalledWith(host.id)
    expect(res.body).toEqual({
      templates: [friendsJson],
      default: DEFAULT_INVITATION_TEMPLATE,
      placeholders: ['name', 'event', 'date'],
      maxTemplates: 20,
      aiEnabled: true,
    })
  })

  it('gives a host who asks for the first time a template to start with', async () => {
    await request(app).get(url).set('Cookie', sessionCookie)
    expect(giveFirstEmailTemplate).toHaveBeenCalledExactlyOnceWith(host.id, {
      name: 'Default invitation',
      ...DEFAULT_INVITATION_TEMPLATE,
    })
    // Given before the list is read, so that it is in the answer.
    expect(vi.mocked(giveFirstEmailTemplate).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(findEmailTemplates).mock.invocationCallOrder[0]!,
    )
  })

  it('gives it once: not to a host who was given it before, even if they have none now', async () => {
    vi.mocked(findUserBySessionId).mockResolvedValue({ ...host, defaultTemplateGiven: true })
    const res = await request(app).get(url).set('Cookie', sessionCookie)
    expect(giveFirstEmailTemplate).not.toHaveBeenCalled()
    expect(res.body.templates).toEqual([])
  })

  it('says when the server cannot write with AI', async () => {
    ai.configured = false
    const res = await request(app).get(url).set('Cookie', sessionCookie)
    expect(res.body.aiEnabled).toBe(false)
  })
})

describe('POST /api/email-templates', () => {
  const post = (body: unknown) =>
    request(app)
      .post(url)
      .set('Cookie', sessionCookie)
      .send(body as object)

  it('creates a template for the signed-in host, trimmed', async () => {
    const res = await post({ name: ' Family ', subject: '  Hi {{name}} ', body: '\nWelcome!\n\n' })
    expect(res.status).toBe(201)
    expect(createEmailTemplate).toHaveBeenCalledWith(host.id, {
      name: 'Family',
      subject: 'Hi {{name}}',
      body: 'Welcome!',
    })
    expect(res.body).toMatchObject({ id: friends.id, name: 'Family', subject: 'Hi {{name}}' })
    expect(res.body).not.toHaveProperty('userId')
  })

  it('refuses an empty name, subject or body', async () => {
    const res = await post({ name: '', subject: ' ', body: '' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([
      'name must not be empty',
      'subject must not be empty',
      'body must not be empty',
    ])
    expect(createEmailTemplate).not.toHaveBeenCalled()
  })

  it('refuses a placeholder that does not exist', async () => {
    const res = await post({ name: 'A', subject: 'Hi {{name}}', body: 'At {{venue}}, {{ nmae }}' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([
      'body: {{venue}} is not a placeholder. You can use {{name}}, {{event}}, {{date}}',
      'body: {{nmae}} is not a placeholder. You can use {{name}}, {{event}}, {{date}}',
    ])
  })

  it('refuses a body that is too long', async () => {
    const res = await post({ name: 'A', subject: 'Hi', body: 'x'.repeat(5001) })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['body must be at most 5000 characters'])
  })

  it('refuses one more than a host can have', async () => {
    vi.mocked(countEmailTemplates).mockResolvedValue(20)
    const res = await post({ name: 'A', subject: 'Hi', body: 'Welcome' })
    expect(res.status).toBe(409)
    expect(res.body.error).toBe('You can have at most 20 email templates. Delete one first')
    expect(createEmailTemplate).not.toHaveBeenCalled()
  })
})

describe('PATCH /api/email-templates/:templateId', () => {
  const patch = (body: unknown) =>
    request(app)
      .patch(oneUrl)
      .set('Cookie', sessionCookie)
      .send(body as object)

  it('changes only the fields that are sent', async () => {
    const res = await patch({ name: ' Close friends ' })
    expect(res.status).toBe(200)
    expect(updateEmailTemplate).toHaveBeenCalledWith(friends.id, host.id, {
      name: 'Close friends',
    })
    expect(res.body).toEqual({ ...friendsJson, name: 'Close friends' })
  })

  it('refuses a body without any field', async () => {
    const res = await patch({})
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['Send at least one of name, subject and body'])
  })

  it('does not find a template of another host', async () => {
    vi.mocked(updateEmailTemplate).mockResolvedValue(undefined)
    const res = await patch({ subject: 'Hi' })
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Email template not found' })
  })

  it('refuses an id that is not a UUID', async () => {
    const res = await request(app)
      .patch(`${url}/friends`)
      .set('Cookie', sessionCookie)
      .send({ subject: 'Hi' })
    expect(res.status).toBe(400)
  })
})

describe('DELETE /api/email-templates/:templateId', () => {
  it('deletes the host’s template', async () => {
    const res = await request(app).delete(oneUrl).set('Cookie', sessionCookie)
    expect(res.status).toBe(204)
    expect(deleteEmailTemplate).toHaveBeenCalledWith(friends.id, host.id)
  })

  it('does not find a template that is gone or not theirs', async () => {
    vi.mocked(deleteEmailTemplate).mockResolvedValue(false)
    const res = await request(app).delete(oneUrl).set('Cookie', sessionCookie)
    expect(res.status).toBe(404)
  })
})

describe('POST /api/email-templates/preview', () => {
  const preview = (body: object) =>
    request(app).post(`${url}/preview`).set('Cookie', sessionCookie).send(body)

  it('returns the email a guest would get, without saving anything', async () => {
    const res = await preview({
      subject: 'Hi {{name}}!',
      body: 'It would be **great** to see you.',
    })
    expect(res.status).toBe(200)
    expect(res.body.subject).toBe('Hi Alex!')
    expect(res.body.html).toContain('<strong>great</strong>')
    expect(res.body.html).toContain('<strong>Ada Lovelace</strong> invited you to')
    expect(res.body.text).toContain('It would be **great** to see you.')
    expect(createEmailTemplate).not.toHaveBeenCalled()
  })

  it('has no working guest link, as the guest and the event are made up', async () => {
    const res = await preview({ subject: '{{event}}', body: 'Hi' })
    expect(res.body.subject).toBe('Your event')
    expect(res.body.html).not.toContain('/rsvp/')
  })

  it('checks the template as saving would', async () => {
    const res = await preview({ subject: 'Hi {{guest}}', body: 'Welcome' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([
      'subject: {{guest}} is not a placeholder. You can use {{name}}, {{event}}, {{date}}',
    ])
  })
})

describe('POST /api/email-templates/draft', () => {
  const draft = (body: object) =>
    request(app).post(`${url}/draft`).set('Cookie', sessionCookie).send(body)

  it('has the AI write a message from the host’s request, and saves nothing', async () => {
    const res = await draft({ prompt: ' Warm and short ' })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ body: 'Hi {{name}},\n\nDo come!' })
    const [system, user] = vi.mocked(writer.write).mock.calls[0]![0]
    expect(system!.role).toBe('system')
    expect(user).toEqual({ role: 'user', content: 'My request: Warm and short' })
    expect(createEmailTemplate).not.toHaveBeenCalled()
  })

  it('tells the AI nothing about the host', async () => {
    await draft({ prompt: 'Warm and short' })
    const sent = JSON.stringify(vi.mocked(writer.write).mock.calls[0]![0])
    for (const personal of [host.email, host.firstName, host.lastName, host.id]) {
      expect(sent).not.toContain(personal)
    }
  })

  it('passes on the message the host has, to change it', async () => {
    await draft({ prompt: 'Shorter', currentBody: 'Hi {{name}}, do come along!' })
    const [, user] = vi.mocked(writer.write).mock.calls[0]![0]
    expect(user!.content).toContain('Hi {{name}}, do come along!')
    expect(user!.content).toContain('My request: Shorter')
  })

  it('keeps the images of the host’s message, and no others', async () => {
    vi.mocked(writer.write).mockResolvedValue(
      'Hi {{name}}!\n\n![Venue](https://cdn.example.com/venue.png)\n\n![New](https://example.com/made-up.png)',
    )
    const res = await draft({
      prompt: 'Warmer',
      currentBody: 'Hello.\n\n![Venue](https://cdn.example.com/venue.png)',
    })
    expect(res.body).toEqual({
      body: 'Hi {{name}}!\n\n![Venue](https://cdn.example.com/venue.png)',
    })
  })

  it('returns text only, with placeholders that exist', async () => {
    vi.mocked(writer.write).mockResolvedValue(
      '```markdown\nHi {{name}}!\n\n![Party](https://example.com/p.png)\n\nSee you at {{venue}}.\n```',
    )
    const res = await draft({ prompt: 'With a picture' })
    expect(res.body).toEqual({ body: 'Hi {{name}}!\n\nSee you at venue.' })
  })

  it('refuses an empty request, and one that is too long', async () => {
    expect((await draft({ prompt: ' ' })).body.details).toEqual(['prompt must not be empty'])
    expect((await draft({ prompt: 'x'.repeat(1001) })).body.details).toEqual([
      'prompt must be at most 1000 characters',
    ])
    expect(writer.write).not.toHaveBeenCalled()
  })

  it('says so when the server has no AI provider', async () => {
    ai.configured = false
    const res = await draft({ prompt: 'Warm and short' })
    expect(res.status).toBe(503)
    expect(res.body).toEqual({ error: 'This server is not set up to write with AI' })
    expect(writer.write).not.toHaveBeenCalled()
  })

  it('says so when the AI fails, without the provider’s own words', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(writer.write).mockRejectedValue(new Error('DeepSeek refused the request (402)'))
    const res = await draft({ prompt: 'Warm and short' })
    expect(res.status).toBe(502)
    expect(res.body).toEqual({ error: 'The AI could not write a message. Try again later' })
  })

  it('says so when the AI writes nothing', async () => {
    vi.mocked(writer.write).mockResolvedValue('  ')
    const res = await draft({ prompt: 'Warm and short' })
    expect(res.status).toBe(502)
    expect(res.body.error).toBe('The AI wrote nothing. Try again, or ask differently')
  })

  it('stops a host who asks too often', async () => {
    for (let i = 0; i < MAX_AI_DRAFTS_PER_HOUR; i++) {
      expect((await draft({ prompt: 'Again' })).status).toBe(200)
    }
    const res = await draft({ prompt: 'Again' })
    expect(res.status).toBe(429)
    expect(res.body.error).toBe(
      'You have reached the limit of 30 AI messages in an hour. Try again later',
    )
    expect(writer.write).toHaveBeenCalledTimes(MAX_AI_DRAFTS_PER_HOUR)
  })
})
