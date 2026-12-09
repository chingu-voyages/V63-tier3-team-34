import { describe, expect, it } from 'vitest'
import { detectImageType } from './image-type.js'

/** An "ftyp" box, the start of AVIF and HEIC files: major brand, version, compatible brands. */
const ftyp = (major: string, ...compatible: string[]): Buffer => {
  const brands = Buffer.from(major + '\0\0\0\0' + compatible.join(''), 'latin1')
  const size = Buffer.alloc(4)
  size.writeUInt32BE(8 + brands.length)
  return Buffer.concat([size, Buffer.from('ftyp', 'latin1'), brands, Buffer.alloc(16)])
}

describe('detectImageType', () => {
  it.each([
    ['a JPEG', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), 'image/jpeg', 'jpg'],
    ['a PNG', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]), 'image/png', 'png'],
    ['a WebP', Buffer.from('RIFF\x24\0\0\0WEBPVP8 ', 'latin1'), 'image/webp', 'webp'],
    ['an AVIF', ftyp('avif', 'mif1', 'miaf'), 'image/avif', 'avif'],
    ['an AVIF with another major brand', ftyp('mif1', 'miaf', 'avif'), 'image/avif', 'avif'],
    ['an AVIF image sequence', ftyp('avis', 'msf1'), 'image/avif', 'avif'],
  ])('recognises %s', (_name, data, contentType, extension) => {
    expect(detectImageType(data)).toEqual({ contentType, extension })
  })

  it.each([
    ['an empty file', Buffer.alloc(0)],
    ['an HTML page', Buffer.from('<!doctype html><script>alert(1)</script>')],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')],
    ['a GIF', Buffer.from('GIF89a\x01\0\x01\0', 'latin1')],
    ['a HEIC photo', ftyp('heic', 'mif1', 'heic')],
    ['a WAV sound, which is also a RIFF file', Buffer.from('RIFF\x24\0\0\0WAVEfmt ', 'latin1')],
    ['a file cut off inside the PNG signature', Buffer.from([0x89, 0x50, 0x4e, 0x47])],
    // "avif" appears after the end of the brand list, where it means nothing.
    ['an ftyp box that names avif outside its brand list', ftypWithTrailingAvif()],
  ])('rejects %s', (_name, data) => {
    expect(detectImageType(data)).toBeNull()
  })
})

function ftypWithTrailingAvif(): Buffer {
  return Buffer.concat([ftyp('heic').subarray(0, 16), Buffer.from('avif', 'latin1')])
}
