/** How many pairs of letters the measure of near names compared while `work` ran: it takes the least of three once for each pair. */
export function pairsMeasured(work: () => void): number {
  const least = Math.min
  let pairs = 0
  Math.min = (...values: number[]) => {
    if (values.length === 3) pairs++
    return least(...values)
  }
  try {
    work()
  } finally {
    Math.min = least
  }
  return pairs
}

/** A dealer of whole numbers under `below` by a seed: the same numbers at every run. */
export function dealerBySeed(seed: number): (below: number) => number {
  let state = seed >>> 0
  return (below) => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) % below
  }
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

/** A word of so many small letters, dealt. */
export function wordDealt(deal: (below: number) => number, length: number): string {
  return Array.from({ length }, () => LETTERS[deal(LETTERS.length)]).join('')
}
