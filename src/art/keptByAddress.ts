import { countedOf } from './counted'

/**
 * What is reckoned of a picture's address, kept by the address itself: an address is megabytes long, and whoever
 * asks of it asks again for every page and every drawing that shows it. The table holds addresses of this many
 * characters together at the most, as the count's own table of verdicts does (./imageText.ts), each counted as
 * the page's memory holds it (`countedOf`): twice its length where it holds a letter past Latin-1.
 */
const KEPT_CHARACTERS = 64_000_000

/** A table of answers that are kept by their addresses: asked by an address. */
export interface KeptByAddress<Answer> {
  (address: string): Answer
  /** Lets every kept address go: each is reckoned again when it is asked for. */
  empty: () => void
  /** How many addresses are kept, and what they count together. */
  holds: () => { addresses: number; counted: number }
}

/**
 * `reckon`, asked once for an address: its answer is kept by the address, and found again by the letters of an
 * address that is equal to it. Past `characters` of kept addresses, and past `addresses` of them where a table
 * names that bound too, the one that was asked for longest ago goes: it is reckoned again when it is asked for.
 * `counted`: what an address counts, where a table counts it otherwise than the page's memory holds it.
 */
export function keptByAddress<Answer>(
  reckon: (address: string) => Answer,
  characters = KEPT_CHARACTERS,
  addresses = Number.POSITIVE_INFINITY,
  counted: (address: string) => number = countedOf,
): KeptByAddress<Answer> {
  const kept = new Map<string, { answer: Answer; counted: number }>()
  let held = 0
  const ask = (address: string): Answer => {
    const known = kept.get(address)
    if (known !== undefined) {
      kept.delete(address)
      kept.set(address, known)
      return known.answer
    }
    const answer = reckon(address)
    // Reckoned once, when the address is laid in: it is not read again when it goes.
    const counts = counted(address)
    kept.set(address, { answer, counted: counts })
    held += counts
    for (const [longestAgo, was] of kept) {
      if (held <= characters && kept.size <= addresses) break
      kept.delete(longestAgo)
      held -= was.counted
    }
    return answer
  }
  const empty = (): void => {
    kept.clear()
    held = 0
  }
  return Object.assign(ask, { empty, holds: () => ({ addresses: kept.size, counted: held }) })
}
