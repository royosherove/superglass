import { SANKEY_RUN } from '../model/sankeyStyle'
import type { ID } from '../model/types'

/**
 * The pace of a Sankey in a run: the amount that one dot stands for.
 *
 * Every dot of a Sankey stands for the same amount and all dots have one speed, so a band of twice the amount
 * carries twice the dots. A round is the time in which every band sends its whole amount once. With the round
 * given, the amount of a dot says how many dots there are, and two bounds say how many there may be:
 *
 * - the dots alive on the bands, with those of the other connectors, stay under a share of the drawing's cap;
 * - no bar sends more than so many dots a second.
 *
 * The amount of a dot is the least plain number (1, 2 or 5 times a power of ten) that keeps both. The dots
 * alive are an average over a round: a band of a small amount sends a dot now and then, never "always one".
 */

/** The seconds in which every band sends its whole amount once. */
export const SANKEY_ROUND_SECONDS = SANKEY_RUN.roundSeconds

const PLAIN_DIGITS = [1, 2, 5] as const

/**
 * Sums of amounts carry the rounding of their additions. A plain amount that is under the least by less than
 * this share is taken, so that amounts that sum to 100 give the same dot in whatever order they are added.
 */
const WITHIN_ROUNDING = 1e-9

export interface SankeyPaceBand {
  /** The bar that the band leaves. */
  from: ID
  amount: number
  /** The length of its middle line, in units of the drawing. */
  length: number
}

export interface SankeyPaceIn {
  bands: readonly SankeyPaceBand[]
  /** The most dots that the drawing lets live at once. */
  cap: number
  /** The dots that the other connectors of the drawing keep alive. */
  others: number
}

export interface SankeyPace {
  /** The amount that one dot stands for: 1, 2 or 5 times a power of ten. */
  dot: number
  /** The seconds of a round. */
  round: number
}

/** A number as it counts here: nought unless it is a finite number above nought. */
const counted = (n: number): number => (Number.isFinite(n) && n > 0 ? n : 0)

/** The least of 1, 2 and 5 times a power of ten that is not under a finite number above nought. */
function plainAtLeast(least: number): number {
  const enough = least * (1 - WITHIN_ROUNDING)
  // The logarithm may be off by one beside a power of ten: the walk upward from it finds the plain amount.
  for (let power = Math.floor(Math.log10(least)); ; power += 1) {
    for (const digit of PLAIN_DIGITS) {
      const plain = Number(`${digit}e${power}`)
      if (plain >= enough) return plain
    }
  }
}

/** The pace of a Sankey, or null where nothing flows or its amounts are past what can be reckoned with. */
export function sankeyPace({ bands, cap, others }: SankeyPaceIn): SankeyPace | null {
  const leaves = new Map<ID, number>()
  let mostLeaves = 0
  // The amount on its way at one time, for each unit of amount that is sent a second.
  let onTheWay = 0
  for (const band of bands) {
    const amount = counted(band.amount)
    const left = (leaves.get(band.from) ?? 0) + amount
    leaves.set(band.from, left)
    mostLeaves = Math.max(mostLeaves, left)
    onTheWay += (amount * counted(band.length)) / SANKEY_RUN.speed
  }
  // Where the other dots leave no room the pace is that of one dot alive: the cap itself refuses the rest.
  const room = Math.max(1, SANKEY_RUN.shareOfCap * counted(cap) - counted(others))
  const least = Math.max(onTheWay / room, mostLeaves / SANKEY_RUN.dotsASecond) / SANKEY_ROUND_SECONDS
  if (!Number.isFinite(least) || least <= 0) return null
  return { dot: plainAtLeast(least), round: SANKEY_ROUND_SECONDS }
}

/** The dots a second that an amount sends at a pace: its whole amount once a round. */
export function sankeyDotsASecond(pace: SankeyPace, amount: number): number {
  return counted(amount) / (pace.dot * pace.round)
}
