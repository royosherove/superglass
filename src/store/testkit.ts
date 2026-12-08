/** What the tests of what the browser remembers (browserMemory.ts) and of its readers are written with. Nothing of the app reads it. */

/**
 * A storage in memory, to stand where the browser has `localStorage` or `sessionStorage` (`vi.stubGlobal`).
 * `items` is what it holds: a test reads there what was kept, to the letter. It is listed as a browser's storage
 * is: `length` is how many keys it holds, and `key(nth)` the nth of them in the order in which they were laid,
 * or null.
 */
export function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    items,
    get length() {
      return items.size
    },
    key: (nth: number) => [...items.keys()][nth] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}
