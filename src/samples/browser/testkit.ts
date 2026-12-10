import type { ExampleCard } from './catalog'

/**
 * Categories and cards of the tests' own, for the rules of the tabs: no example of the app names one of these
 * categories, so a row that uses them holds the rule and not today's list of examples. Each is marked for
 * "Start here": its first card stands there too.
 */
export const ELEVEN_KINDS = Array.from({ length: 11 }, (_, n) => ({ id: `kind-${n + 1}`, name: `Kind ${n + 1}`, startHere: true }))

/** A card by its id and its category. A card of no category is what the blank diagram's is. */
export const cardOf = (id: string, category: string | null, meta = '1 layer, 2 shapes'): ExampleCard => ({
  id,
  name: id,
  description: `The card ${id}.`,
  category,
  meta,
  background: '#0f2440',
})
