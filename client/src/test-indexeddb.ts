/**
 * jsdom has no IndexedDB. This is just enough of one for the tests of what the app keeps there
 * (components/dashboard/eventDraft.ts): a database of key-value stores, held in memory, that
 * answers a moment later like the real thing. Use it with `vi.stubGlobal('indexedDB', ...)`.
 */
export function fakeIndexedDB() {
  const stores = new Map<string, Map<string, unknown>>()
  const later = (run: () => void) => setTimeout(run, 0)

  const database = {
    createObjectStore: (name: string) => void stores.set(name, new Map()),
    close: () => {},
    transaction(name: string) {
      const records = stores.get(name)!
      const transaction = {
        error: null,
        oncomplete: null as (() => void) | null,
        onabort: null as (() => void) | null,
        objectStore: () => ({
          put: (value: unknown, key: string) => {
            records.set(key, value)
            return { result: key }
          },
          get: (key: string) => ({ result: records.get(key) }),
          delete: (key: string) => {
            records.delete(key)
            return { result: undefined }
          },
        }),
      }
      later(() => transaction.oncomplete?.())
      return transaction
    },
  }

  return {
    open() {
      const opening = {
        result: database,
        error: null,
        onupgradeneeded: null as (() => void) | null,
        onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null,
      }
      later(() => {
        if (stores.size === 0) opening.onupgradeneeded?.()
        opening.onsuccess?.()
      })
      return opening
    },
  }
}
