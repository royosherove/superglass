/**
 * Keyboard movement between the cards of the examples browser.
 *
 * The cards wrap into rows of however many fit, the last row can be shorter, and one cell holds a short stack
 * of smaller cards, so "up" and "down" are worked out from where the cards actually are on screen rather than
 * from a column count.
 */

/** A card's box on screen (any consistent unit; only relative positions matter). */
export interface CardRect {
  left: number
  top: number
  width: number
  height: number
}

/** Sub-pixel layout can put edges that should line up a fraction of a pixel apart. */
const SLACK = 2

/**
 * The card a key press leads to, or the same index when the key does not move the focus.
 * `rects` are the cards in reading order. Left / right step through that order (running on to the next row);
 * up / down go to the nearest card above / below, staying in the same column when there is one there;
 * Home / End jump to the first / last card.
 */
export function moveFocus(rects: readonly CardRect[], index: number, key: string): number {
  if (rects.length === 0) return 0
  const last = rects.length - 1
  const at = Math.max(0, Math.min(last, index))
  switch (key) {
    case 'ArrowRight':
      return Math.min(last, at + 1)
    case 'ArrowLeft':
      return Math.max(0, at - 1)
    case 'ArrowDown':
      return nearestBeyond(rects, at, 1)
    case 'ArrowUp':
      return nearestBeyond(rects, at, -1)
    case 'Home':
      return 0
    case 'End':
      return last
    default:
      return at
  }
}

/**
 * The closest card that lies wholly below (`direction` 1) or above (−1) the card at `at`.
 * Cards that share a column with it win over cards that do not; among equals the nearer one wins, then the
 * one whose centre is closest sideways.
 */
function nearestBeyond(rects: readonly CardRect[], at: number, direction: 1 | -1): number {
  const here = rects[at]
  const centre = here.left + here.width / 2
  let best = at
  let bestScore: Score | null = null

  rects.forEach((r, i) => {
    if (i === at) return
    const gap = direction === 1 ? r.top - (here.top + here.height) : here.top - (r.top + r.height)
    if (gap < -SLACK) return
    const overlap = Math.min(here.left + here.width, r.left + r.width) - Math.max(here.left, r.left)
    const score: Score = {
      sameColumn: overlap > SLACK,
      gap: Math.max(0, gap),
      offset: Math.abs(r.left + r.width / 2 - centre),
    }
    if (bestScore === null || isBetter(score, bestScore)) {
      best = i
      bestScore = score
    }
  })
  return best
}

interface Score {
  sameColumn: boolean
  /** Distance to the card, edge to edge. */
  gap: number
  /** Sideways distance between the two centres. */
  offset: number
}

function isBetter(a: Score, b: Score): boolean {
  if (a.sameColumn !== b.sameColumn) return a.sameColumn
  // Gaps within the slack of each other belong to the same row.
  if (Math.abs(a.gap - b.gap) > SLACK) return a.gap < b.gap
  return a.offset < b.offset
}
