import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { ImageStorage } from './image-storage.js'

/**
 * Keeps images as files in `dir`, which the server serves itself at `publicBaseUrl` (app.ts).
 * For development and tests: on Cloud Run the disk is wiped with every deploy and is not shared
 * between instances, so production uses a bucket instead (gcs-storage.ts).
 */
export function createDiskStorage(dir: string, publicBaseUrl: string): ImageStorage {
  const root = path.resolve(dir)
  const urlPrefix = `${publicBaseUrl}/`

  const pathFor = (key: string): string => {
    const file = path.resolve(root, key)
    if (!file.startsWith(root + path.sep)) {
      throw new Error(`Image key points outside the uploads folder: ${key}`)
    }
    return file
  }

  return {
    // The content type is not stored: express.static works it out from the file extension.
    async save(key, data) {
      const file = pathFor(key)
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, data)
      return urlPrefix + key
    },
    async remove(key) {
      await rm(pathFor(key), { force: true })
    },
    keyFromUrl: (url) => (url.startsWith(urlPrefix) ? url.slice(urlPrefix.length) : null),
  }
}
