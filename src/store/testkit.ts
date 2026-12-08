/** What the tests of what the browser remembers (browserMemory.ts) and of its readers are written with. Nothing of the app reads it. */

/**
 * A storage in memory, to stand where the browser has `localStorage` or `sessionStorage` (`vi.stubGlobal`).
 * `items` is what it holds: a test reads there what was kept, to the letter.
 */
export function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}
