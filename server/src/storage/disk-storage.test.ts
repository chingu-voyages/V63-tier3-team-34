import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDiskStorage } from './disk-storage.js'
import type { ImageStorage } from './image-storage.js'

const baseUrl = 'http://localhost:5173/api/uploads'
const key = 'events/0b9d3f0e-6c1f-4f65-9d0f-3f1f0a3c8a11/14835685-efc2-45f6-b5fc-c78b59d99fc0.png'

let dir: string
let storage: ImageStorage

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'uploads-test-'))
  storage = createDiskStorage(dir, baseUrl)
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('disk storage', () => {
  it('writes the file, creating its folders, and returns the public URL', async () => {
    const url = await storage.save(key, Buffer.from('image bytes'), 'image/png')
    expect(url).toBe(`${baseUrl}/${key}`)
    expect(await readFile(path.join(dir, key), 'utf8')).toBe('image bytes')
  })

  it('removes a file, and does not mind one that is already gone', async () => {
    await storage.save(key, Buffer.from('image bytes'), 'image/png')
    await storage.remove(key)
    await expect(stat(path.join(dir, key))).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(storage.remove(key)).resolves.toBeUndefined()
  })

  it('finds the key in its own URLs only', () => {
    expect(storage.keyFromUrl(`${baseUrl}/${key}`)).toBe(key)
    expect(storage.keyFromUrl('https://images.unsplash.com/photo-1?w=600')).toBeNull()
    expect(storage.keyFromUrl(`http://localhost:5173/api/uploads-other/${key}`)).toBeNull()
  })

  it('refuses a key that points outside the uploads folder', async () => {
    await expect(storage.save('../outside.png', Buffer.from('x'), 'image/png')).rejects.toThrow(
      'outside the uploads folder',
    )
    await expect(storage.remove('events/../../outside.png')).rejects.toThrow(
      'outside the uploads folder',
    )
  })
})
