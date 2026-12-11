import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EmailTemplate, User } from '../db/schema.js'
import { DEFAULT_INVITATION_TEMPLATE } from '../mail/email-template.js'

vi.mock('../db/email-templates-repo.js', () => ({
  findEmailTemplate: vi.fn(),
  saveEmailTemplate: vi.fn(),
  deleteEmailTemplate: vi.fn(),
}))
vi.mock('../db/sessions-repo.js', () => ({
  findUserBySessionId: vi.fn(),
}))

const { findEmailTemplate, saveEmailTemplate, deleteEmailTemplate } =
  await import('../db/email-templates-repo.js')
const { findUserBySessionId } = await import('../db/sessions-repo.js')
const { app } = await import('../app.js')

const host: User = {
  id: '0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  avatarUrl: null,
  createdAt: new Date('2026-11-01T00:00:00Z'),
  updatedAt: new Date('2026-11-01T00:00:00Z'),
}

const saved: EmailTemplate = {
  userId: host.id,
  subject: 'Come along, {{name}}!',
  body: 'Hi {{name}},\n\nIt would be **great** to see you.',
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-02T00:00:00Z'),
}

const url = '/api/email-templates/invitation'
const sessionCookie = 'session=test-token'

beforeEach(() => {
  vi.mocked(findEmailTemplate).mockReset().mockResolvedValue(undefined)
  vi.mocked(saveEmailTemplate)
    .mockReset()
    .mockImplementation(async (userId, input) => ({ ...saved, ...input, userId }))
  vi.mocked(deleteEmailTemplate).mockReset().mockResolvedValue()
  vi.mocked(findUserBySessionId).mockReset().mockResolvedValue(host)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the invitation template routes', () => {
  it.each([
    ['get', url],
    ['put', url],
    ['delete', url],
    ['post', `${url}/preview`],
  ] as const)('need a login: %s %s', async (method, path) => {
    const res = await request(app)[method](path).send({})
    expect(res.status).toBe(401)
  })
})

describe('GET /api/email-templates/invitation', () => {
  it('has no template for a host who has not saved one, and the one to start from', async () => {
    const res = await request(app).get(url).set('Cookie', sessionCookie)
    expect(res.status).toBe(200)
    expect(findEmailTemplate).toHaveBeenCalledWith(host.id)
    expect(res.body).toEqual({
      template: null,
      default: DEFAULT_INVITATION_TEMPLATE,
      placeholders: ['name', 'event', 'date'],
    })
  })

  it('returns the host’s template', async () => {
    vi.mocked(findEmailTemplate).mockResolvedValue(saved)
    const res = await request(app).get(url).set('Cookie', sessionCookie)
    expect(res.body.template).toEqual({
      subject: saved.subject,
      body: saved.body,
      updatedAt: '2026-12-02T00:00:00.000Z',
    })
  })
})

describe('PUT /api/email-templates/invitation', () => {
  const put = (body: unknown) =>
    request(app)
      .put(url)
      .set('Cookie', sessionCookie)
      .send(body as object)

  it('saves the template of the signed-in host, trimmed', async () => {
    const res = await put({ subject: '  Hi {{name}} ', body: '\nWelcome!\n\n' })
    expect(res.status).toBe(200)
    expect(saveEmailTemplate).toHaveBeenCalledWith(host.id, {
      subject: 'Hi {{name}}',
      body: 'Welcome!',
    })
    expect(res.body.template).toMatchObject({ subject: 'Hi {{name}}', body: 'Welcome!' })
  })

  it('refuses an empty subject or body', async () => {
    const res = await put({ subject: ' ', body: '' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['subject must not be empty', 'body must not be empty'])
    expect(saveEmailTemplate).not.toHaveBeenCalled()
  })

  it('refuses a placeholder that does not exist', async () => {
    const res = await put({ subject: 'Hi {{name}}', body: 'See you at {{venue}}, {{ nmae }}' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([
      'body: {{venue}} is not a placeholder. You can use {{name}}, {{event}}, {{date}}',
      'body: {{nmae}} is not a placeholder. You can use {{name}}, {{event}}, {{date}}',
    ])
  })

  it('refuses a body that is too long', async () => {
    const res = await put({ subject: 'Hi', body: 'x'.repeat(5001) })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual(['body must be at most 5000 characters'])
  })
})

describe('DELETE /api/email-templates/invitation', () => {
  it('goes back to the built-in email', async () => {
    const res = await request(app).delete(url).set('Cookie', sessionCookie)
    expect(res.status).toBe(204)
    expect(deleteEmailTemplate).toHaveBeenCalledWith(host.id)
  })
})

describe('POST /api/email-templates/invitation/preview', () => {
  it('returns the email a guest would get, without saving anything', async () => {
    const res = await request(app)
      .post(`${url}/preview`)
      .set('Cookie', sessionCookie)
      .send({ subject: 'Hi {{name}}!', body: 'It would be **great** to see you.' })
    expect(res.status).toBe(200)
    expect(res.body.subject).toBe('Hi Alex!')
    expect(res.body.html).toContain('<strong>great</strong>')
    expect(res.body.html).toContain('<strong>Ada Lovelace</strong> invited you to')
    expect(res.body.text).toContain('It would be **great** to see you.')
    expect(saveEmailTemplate).not.toHaveBeenCalled()
  })

  it('has no working guest link, as the guest and the event are made up', async () => {
    const res = await request(app)
      .post(`${url}/preview`)
      .set('Cookie', sessionCookie)
      .send({ subject: '{{event}}', body: 'Hi' })
    expect(res.body.subject).toBe('Your event')
    expect(res.body.html).not.toContain('/rsvp/')
  })

  it('checks the template as saving would', async () => {
    const res = await request(app)
      .post(`${url}/preview`)
      .set('Cookie', sessionCookie)
      .send({ subject: 'Hi {{guest}}', body: 'Welcome' })
    expect(res.status).toBe(400)
    expect(res.body.details).toEqual([
      'subject: {{guest}} is not a placeholder. You can use {{name}}, {{event}}, {{date}}',
    ])
  })
})
