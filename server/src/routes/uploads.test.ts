import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../db/schema.js'

vi.mock('../db/sessions-repo.js', () => ({
  findUserBySessionId: vi.fn(),
}))

// Nothing is written anywhere: the storage only records what it was asked to keep.
vi.mock('../storage/index.js', () => ({
  imagesOnDisk: false,
  DISK_IMAGES_PATH: '/api/uploads',
  imageStorage: { save: vi.fn(), remove: vi.fn(), keyFromUrl: vi.fn() },
}))

const { findUserBySessionId } = await import('../db/sessions-repo.js')
const { imageStorage } = await import('../storage/index.js')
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

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64),
])
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)])

const unsupported = { error: 'The image must be a JPEG, PNG, WebP or AVIF file' }

beforeEach(() => {
  vi.mocked(findUserBySessionId).mockReset().mockResolvedValue(host)
  vi.mocked(imageStorage.save)
    .mockReset()
    .mockImplementation(async (key) => `https://storage.example.com/${key}`)
})

const upload = (contentType: string, body: Buffer | string) =>
  request(app)
    .post('/api/uploads')
    .set('Cookie', 'session=test-token')
    .set('Content-Type', contentType)
    .send(body)

describe('POST /api/uploads', () => {
  it('stores the image under the user and returns its URL', async () => {
    const res = await upload('image/png', png)
    expect(res.status).toBe(201)

    const [key, data, contentType] = vi.mocked(imageStorage.save).mock.calls[0]!
    expect(key).toMatch(new RegExp(`^events/${host.id}/[0-9a-f-]{36}\\.png$`))
    expect(data).toEqual(png)
    expect(contentType).toBe('image/png')
    expect(res.body).toEqual({ url: `https://storage.example.com/${key}` })
  })

  it('goes by the bytes of the file, not by the Content-Type of the request', async () => {
    const res = await upload('image/png', jpeg)
    expect(res.status).toBe(201)
    const [key, , contentType] = vi.mocked(imageStorage.save).mock.calls[0]!
    expect(key).toMatch(/\.jpg$/)
    expect(contentType).toBe('image/jpeg')
  })

  it('gives every upload its own key', async () => {
    await upload('image/png', png)
    await upload('image/png', png)
    const [first, second] = vi.mocked(imageStorage.save).mock.calls.map(([key]) => key)
    expect(first).not.toBe(second)
  })

  it('rejects a request without a session before reading the file', async () => {
    const res = await request(app).post('/api/uploads').set('Content-Type', 'image/png').send(png)
    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Authentication required' })
    expect(imageStorage.save).not.toHaveBeenCalled()
  })

  it.each([
    ['a file that is not an image, sent as one', 'image/png', '<script>alert(1)</script>'],
    ['an image type the app does not accept', 'image/svg+xml', '<svg></svg>'],
    ['a body that is not sent as an image', 'application/octet-stream', png],
    ['a JSON body', 'application/json', '{"image":"kickoff.png"}'],
    ['an empty body', 'image/png', ''],
  ])('rejects %s', async (_name, contentType, body) => {
    const res = await upload(contentType, body)
    expect(res.status).toBe(415)
    expect(res.body).toEqual(unsupported)
    expect(imageStorage.save).not.toHaveBeenCalled()
  })

  it('accepts an image of exactly 5 MB and rejects one byte more', async () => {
    const limit = 5 * 1024 * 1024
    const atLimit = Buffer.concat([png, Buffer.alloc(limit - png.length)])

    expect((await upload('image/png', atLimit)).status).toBe(201)

    const res = await upload('image/png', Buffer.concat([atLimit, Buffer.alloc(1)]))
    expect(res.status).toBe(413)
    expect(res.body).toEqual({ error: 'The image must be 5 MB or smaller' })
    expect(imageStorage.save).toHaveBeenCalledTimes(1)
  })

  it('answers 500 when the storage fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(imageStorage.save).mockRejectedValue(new Error('bucket is gone'))
    const res = await upload('image/png', png)
    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Internal server error' })
    logged.mockRestore()
  })
})
