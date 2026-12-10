/** Where the bytes of uploaded images are kept. The database only stores the URL of an image. */
export interface ImageStorage {
  /** Stores an image under `key` and resolves to the URL browsers load it from. */
  save(key: string, data: Buffer, contentType: string): Promise<string>
  /** Removes an image. One that is already gone is not an error. */
  remove(key: string): Promise<void>
  /** The key of an image this storage holds, or null for a URL that points anywhere else. */
  keyFromUrl(url: string): string | null
}
