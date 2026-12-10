import { Storage } from '@google-cloud/storage'
import type { ImageStorage } from './image-storage.js'

/**
 * Keeps images in a Google Cloud Storage bucket whose objects are publicly readable, so the
 * browser loads them straight from Google and not through this server.
 *
 * No credentials are passed: the client signs in as whatever the environment provides, which on
 * Cloud Run is the service's own account. That account needs Storage Object Admin on the bucket.
 */
export function createGcsStorage(bucketName: string): ImageStorage {
  const bucket = new Storage().bucket(bucketName)
  const urlPrefix = `https://storage.googleapis.com/${bucketName}/`

  return {
    async save(key, data, contentType) {
      await bucket.file(key).save(data, {
        // One request instead of a resumable session: the images are small.
        resumable: false,
        contentType,
        // A key is never reused for other bytes, so browsers may keep the image for good.
        metadata: { cacheControl: 'public, max-age=31536000, immutable' },
      })
      return urlPrefix + key
    },
    async remove(key) {
      await bucket.file(key).delete({ ignoreNotFound: true })
    },
    keyFromUrl: (url) => (url.startsWith(urlPrefix) ? url.slice(urlPrefix.length) : null),
  }
}
