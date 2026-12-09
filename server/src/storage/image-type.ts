export interface ImageType {
  contentType: string
  extension: string
}

const jpeg: ImageType = { contentType: 'image/jpeg', extension: 'jpg' }
const png: ImageType = { contentType: 'image/png', extension: 'png' }
const webp: ImageType = { contentType: 'image/webp', extension: 'webp' }
const avif: ImageType = { contentType: 'image/avif', extension: 'avif' }

/** The file extensions `detectImageType` can return. */
export const imageExtensions = [jpeg, png, webp, avif].map((type) => type.extension)

const hasBytes = (data: Buffer, bytes: number[]): boolean =>
  data.length >= bytes.length && bytes.every((byte, index) => data[index] === byte)

const text = (data: Buffer, start: number, end: number): string =>
  data.toString('latin1', start, end)

/**
 * Which kind of image the bytes are, or null when they are none of the kinds the app accepts.
 *
 * Read from the first bytes of the file and not from the Content-Type header or the file name,
 * which say whatever the sender likes: an HTML page sent as "image/png" must not end up on a
 * public URL.
 */
export function detectImageType(data: Buffer): ImageType | null {
  if (hasBytes(data, [0xff, 0xd8, 0xff])) return jpeg
  if (hasBytes(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return png
  if (text(data, 0, 4) === 'RIFF' && text(data, 8, 12) === 'WEBP') return webp

  // AVIF starts with an "ftyp" box: its length, "ftyp", then a list of four-letter brands with
  // a version number in second place. HEIC photos have the same box but other brands.
  if (text(data, 4, 8) === 'ftyp') {
    const boxEnd = Math.min(data.readUInt32BE(0), data.length)
    for (let at = 8; at + 4 <= boxEnd; at += 4) {
      if (at === 12) continue
      const brand = text(data, at, at + 4)
      if (brand === 'avif' || brand === 'avis') return avif
    }
  }
  return null
}
