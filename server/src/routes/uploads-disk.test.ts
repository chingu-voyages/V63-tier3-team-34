import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { User } from '../db/schema.js'

// The whole path of an upload in development, where no bucket is configured: the file is
// written to a folder and the server serves it back. Only the login is faked.
//
// The app reads its settings when it is imported, which happens further down.
const dir = mkdtempSync(path.join(tmpdir(), 'uploads-test-'))
process.env.UPLOADS_DIR = dir
process.env.GCS_BUCKET = ''
process.env.CLIENT_ORIGIN = 'http://localhost:5173'

vi.mock('../db/sessions-repo.js', () => ({
  findUserBySessionId: vi.fn(),
}))

const { findUserBySessionId } = await import('../db/sessions-repo.js')
const { app } = await import('../app.js')

const host = { id: '0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11' } as User
vi.mocked(findUserBySessionId).mockResolvedValue(host)

afterAll(() => rmSync(dir, { recursive: true, force: true }))

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('the rest of the image'),
])

describe('uploads without a bucket', () => {
  it('stores the image on disk and serves it at the URL it returned', async () => {
    const uploaded = await request(app)
      .post('/api/uploads')
      .set('Cookie', 'session=test-token')
      .set('Content-Type', 'image/png')
      .send(png)
    expect(uploaded.status).toBe(201)

    // An address on the client's origin, whose /api proxy leads back to this server.
    const url = new URL(uploaded.body.url)
    expect(url.origin).toBe('http://localhost:5173')
    expect(url.pathname).toMatch(new RegExp(`^/api/uploads/events/${host.id}/[0-9a-f-]{36}\\.png$`))

    const served = await request(app).get(url.pathname)
    expect(served.status).toBe(200)
    expect(served.headers['content-type']).toBe('image/png')
    expect(served.headers['x-content-type-options']).toBe('nosniff')
    expect(served.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(served.body).toEqual(png)
  })

  it('answers 404 for an image that is not there, and does not list folders', async () => {
    for (const missing of ['/api/uploads/events/nobody/nothing.png', '/api/uploads/events/']) {
      const res = await request(app).get(missing)
      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: `Route not found: GET ${missing}` })
    }
  })

  it('does not serve files from outside the uploads folder', async () => {
    const res = await request(app).get('/api/uploads/..%2F..%2Fpackage.json')
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.text).not.toContain('"dependencies"')
  })
})
