import { randomUUID } from 'node:crypto'
import { HttpError } from '../errors/http-error.js'
import { detectImageType, imageExtensions } from '../storage/image-type.js'
import { imageStorage } from '../storage/index.js'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export const unsupportedImage = (): HttpError =>
  new HttpError(415, 'The image must be a JPEG, PNG, WebP or AVIF file')

export const imageTooLarge = (): HttpError =>
  new HttpError(413, 'The image must be 5 MB or smaller')

// Images are stored as events/<id of the user who uploaded it>/<random id>.<extension>.
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const eventImageKey = new RegExp(`^events/(${UUID})/${UUID}\\.(?:${imageExtensions.join('|')})$`)

/** Stores an image for one of the user's events and resolves to its public URL. */
export async function saveEventImage(data: Buffer, userId: string): Promise<string> {
  const type = detectImageType(data)
  if (!type) throw unsupportedImage()
  const key = `events/${userId}/${randomUUID()}.${type.extension}`
  return imageStorage.save(key, data, type.contentType)
}

/**
 * Removes the file behind an event's `imageUrl` once the event no longer shows it.
 *
 * Only a file that this user uploaded is removed. `imageUrl` accepts any link, so an event can
 * point at an image hosted elsewhere, which is not ours to delete, or at another user's upload,
 * which must outlive this event. A failure is logged and not passed on: the event was already
 * changed, and a leftover file is harmless.
 */
export async function removeEventImage(url: string | null, userId: string): Promise<void> {
  if (!url) return
  const key = imageStorage.keyFromUrl(url)
  if (!key || eventImageKey.exec(key)?.[1] !== userId) return
  try {
    await imageStorage.remove(key)
  } catch (err) {
    console.error(`Could not remove the image ${key}`, err)
  }
}
