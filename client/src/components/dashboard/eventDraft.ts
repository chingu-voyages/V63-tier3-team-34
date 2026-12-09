import type { EventData } from './CreateEvent'

/**
 * The create-event form of a visitor who is not signed in ("Try Demo"), kept in the browser while
 * they log in. Login is a full-page trip to the server and to GitHub or Google, which empties
 * everything React holds, so the form is written here first and read back on the dashboard.
 *
 * The values go to `sessionStorage`: it belongs to this tab, survives the trip and is gone when
 * the tab closes. A picked picture is too large for it and goes to IndexedDB instead.
 */
export interface EventDraft {
  event: EventData
  /**
   * The picture that was picked: `kept` when `loadDraftImage` has it, `lost` when the browser
   * would not store it and it has to be picked again.
   */
  image: 'none' | 'kept' | 'lost'
}

const DRAFT_KEY = 'eventai:event-draft'

const IMAGE_DB = 'eventai'
const IMAGE_STORE = 'event-draft'
const IMAGE_KEY = 'image'

/** A file as plain data: every browser can store this, which is not true of a `File` itself. */
interface StoredImage {
  bytes: ArrayBuffer
  name: string
  type: string
  lastModified: number
}

/** Runs one request on the image store. Rejects when the browser has no IndexedDB to offer. */
function onImageStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(IMAGE_DB, 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore(IMAGE_STORE)
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const db = opening.result
      try {
        const transaction = db.transaction(IMAGE_STORE, mode)
        const request = run(transaction.objectStore(IMAGE_STORE))
        transaction.oncomplete = () => {
          db.close()
          resolve(request.result)
        }
        transaction.onabort = () => {
          db.close()
          reject(transaction.error)
        }
      } catch (error) {
        db.close()
        reject(error)
      }
    }
  })
}

/**
 * Keeps what is in the form, and the picture that was picked for it, for after the login.
 * Never rejects: a browser that refuses to store something only makes the draft less complete.
 */
export async function saveEventDraft(event: EventData, image: File | null): Promise<void> {
  let kept: EventDraft['image'] = 'none'
  try {
    if (image) {
      const stored: StoredImage = {
        bytes: await image.arrayBuffer(),
        name: image.name,
        type: image.type,
        lastModified: image.lastModified,
      }
      await onImageStore('readwrite', (store) => store.put(stored, IMAGE_KEY))
      kept = 'kept'
    } else {
      // The picture of an earlier draft does not belong to this one.
      await onImageStore('readwrite', (store) => store.delete(IMAGE_KEY))
    }
  } catch {
    if (image) kept = 'lost'
  }

  try {
    const draft: EventDraft = { event, image: kept }
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Storage is switched off or full: the visitor starts again with an empty form.
  }
}

/** The draft that is waiting, or `null`. Reading leaves it in place: see `discardEventDraft`. */
export function readEventDraft(): EventDraft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? 'null') as EventDraft | null
    // Anything that is not a draft this code wrote is treated as no draft at all.
    if (typeof draft?.event?.title !== 'string') return null
    if (!['none', 'kept', 'lost'].includes(draft.image)) return null
    return draft
  } catch {
    return null
  }
}

export const hasEventDraft = (): boolean => readEventDraft() !== null

/** The picture of the draft, or `null` when there is none or it cannot be read. */
export async function loadDraftImage(): Promise<File | null> {
  try {
    const stored = await onImageStore<StoredImage | undefined>('readonly', (store) =>
      store.get(IMAGE_KEY),
    )
    if (!stored) return null
    return new File([stored.bytes], stored.name, {
      type: stored.type,
      lastModified: stored.lastModified,
    })
  } catch {
    return null
  }
}

/** Forgets the draft and its picture: once its event is saved, or the form is given up. */
export function discardEventDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    // Nothing was stored in the first place.
  }
  void onImageStore('readwrite', (store) => store.delete(IMAGE_KEY)).catch(() => {})
}
