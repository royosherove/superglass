import { countedOf } from './counted'

/**
 * What is reckoned of a picture's address, kept by the address itself: an address is megabytes long, and whoever
 * asks of it asks again for every page and every drawing that shows it. The table holds addresses of this many
 * characters together at the most, as the count's own table of verdicts does (./imageText.ts), each counted as
 * the page's memory holds it (`countedOf`): twice its length where it holds a letter past Latin-1.
 */
const KEPT_CHARACTERS = 64_000_000

/**
 * `reckon`, asked once for an address: its answer is kept by the address, and found again by the letters of an
 * address that is equal to it. Past `characters` of kept addresses the one that was asked for longest ago goes:
 * it is reckoned again when it is asked for.
 */
export function keptByAddress<Answer>(reckon: (address: string) => Answer, characters = KEPT_CHARACTERS): (address: string) => Answer {
  const kept = new Map<string, { answer: Answer; counted: number }>()
  let held = 0
  return (address) => {
    const known = kept.get(address)
    if (known !== undefined) {
      kept.delete(address)
      kept.set(address, known)
      return known.answer
    }
    const answer = reckon(address)
    // Reckoned once, when the address is laid in: it is not read again when it goes.
    const counted = countedOf(address)
    kept.set(address, { answer, counted })
    held += counted
    for (const [longestAgo, was] of kept) {
      if (held <= characters) break
      kept.delete(longestAgo)
      held -= was.counted
    }
    return answer
  }
}
