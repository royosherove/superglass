/*
 * A count of one stage that the pages of its notes share: each page says what it asks as it is drawn, and each
 * is told its share. Pure: no canvas and no scene.
 */

/** What every page says of itself where it asks for a share. */
export interface PageClaim {
  /** The note is in the person's hand: it comes before every other. */
  inHand: boolean
  /** How far the page is from the reader: a nearer page comes before a farther one. */
  far: number
}

/** The pages in the order in which they are given their shares: the note in hand, then the nearest first. */
export function nearestFirst<Page, Claim extends PageClaim>(claims: Iterable<readonly [Page, Claim]>): (readonly [Page, Claim])[] {
  return [...claims].sort(([, a], [, b]) => Number(b.inHand) - Number(a.inHand) || a.far - b.far)
}

/** True where two pages stand alike before the count: neither comes before the other for where it is. */
export const standsAlike = (a: PageClaim, b: PageClaim): boolean => a.inHand === b.inHand && a.far === b.far

/** One count for each stage: whoever asks, asks that of the stage it is drawn on. */
export function countOfStages<Count extends object>(make: () => Count): (stage: object) => Count {
  const counts = new WeakMap<object, Count>()
  return (stage) => {
    const known = counts.get(stage)
    if (known) return known
    const made = make()
    counts.set(stage, made)
    return made
  }
}

/** The count of a stage, as the pages are told of it. */
export interface Shares<Page, Claim> {
  /**
   * What `page` asks now, or null where it asks for nothing: said once a frame. True where that differs from what
   * it asked before. The shares are made anew when a page asks a second time, of what was asked until then: once
   * a frame, of the frame before.
   */
  claim: (page: Page, claim: Claim | null) => boolean
  /** `page` is gone or draws something else: it asks for nothing until it says what it asks again. */
  release: (page: Page) => void
  /** The share of `page`: none until the round after it asked. */
  shareOf: (page: Page) => number
}

/**
 * A count whose shares `shared` reckons of what the pages ask and of the share that each `held` until then, and
 * which holds two asks for one where `same` says so.
 */
export function sharesOf<Page, Claim>(
  shared: (claims: Iterable<readonly [Page, Claim]>, held: (page: Page) => number) => Map<Page, number>,
  same: (a: Claim, b: Claim) => boolean,
): Shares<Page, Claim> {
  const claims = new Map<Page, Claim>()
  const asked = new Set<Page>()
  let shares = new Map<Page, number>()
  let stale = false
  return {
    claim(page, claim) {
      if (asked.has(page)) {
        asked.clear()
        const before = shares
        if (stale) shares = shared(claims, (held) => before.get(held) ?? 0)
        stale = false
      }
      asked.add(page)
      const was = claims.get(page)
      if (was === undefined || claim === null ? was === undefined && claim === null : same(was, claim)) return false
      if (claim) claims.set(page, claim)
      else claims.delete(page)
      stale = true
      return true
    },
    release(page) {
      // Taken out whatever stands: a page that goes in a round in which another asked otherwise is gone too.
      if (claims.delete(page)) stale = true
    },
    shareOf: (page) => shares.get(page) ?? 0,
  }
}
