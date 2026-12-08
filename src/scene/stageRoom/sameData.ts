/**
 * Whether two answers made of numbers, words, lists and plain objects say the same, to the letter. The room's
 * pass holds what it was told against what it was told last with this, and so does the reader of the page: a
 * frame in which nothing changed costs this comparison and no more.
 */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every((key) => sameData((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
}
