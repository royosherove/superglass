import type { Seconds } from '../../../../model/types'

/**
 * The value axis of a chart in the Results dock (docs/design/ai-factory-simulate.md, 10.1): one axis, linear,
 * from zero to a round number at or above the largest value drawn. Pure.
 */

/** What a chart's values are: a count, a length of time in seconds, a sum of money in dollars. */
export type ChartUnit = 'count' | 'time' | 'money'

const MINUTE: Seconds = 60
const HOUR: Seconds = 3600
const DAY: Seconds = 86_400

/** The round numbers of a decade: an axis may end at 1.5, 15, 150 and so on. */
const DECADE: readonly number[] = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]

/** The round lengths of time, unit by unit: 0.5 s, 45 s, 20 min, 12 h, 3 days. */
const TIMES: ReadonlyArray<{ each: Seconds; steps: readonly number[] }> = [
  { each: 0.01, steps: [1, 2, 5, 10, 20, 50] },
  { each: 1, steps: [1, 2, 5, 10, 15, 20, 30, 45] },
  { each: MINUTE, steps: [1, 2, 5, 10, 15, 20, 30, 45] },
  { each: HOUR, steps: [1, 2, 3, 4, 6, 8, 12, 16] },
  { each: DAY, steps: [1, 2, 3, 4, 5, 7, 10, 14, 21, 28] },
]

/** The first of 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 times a power of ten that is not below a value above zero. */
function decadeAbove(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value))
  // A hair of slack, so that 150 reads as 1.5 hundreds whatever the division's last bit says.
  const step = DECADE.find((candidate) => candidate * power >= value * (1 - 1e-9)) ?? 10
  return Number((step * power).toPrecision(12))
}

/**
 * The round number an axis ends at: the first one at or above the largest value. Counts end at a whole number
 * (1 at least), times at a round length in their own unit (never "100 min": 2 h), money at a round sum down to
 * a cent. An axis with nothing on it still has an end: 1, a minute, a dollar.
 */
export function roundAbove(value: number, unit: ChartUnit = 'count'): number {
  const largest = Number.isFinite(value) && value > 0 ? value : 0
  if (unit === 'time') {
    if (largest === 0) return MINUTE
    for (const { each, steps } of TIMES) {
      for (const step of steps) if (step * each >= largest * (1 - 1e-9)) return Number((step * each).toPrecision(12))
    }
    return decadeAbove(largest / DAY) * DAY
  }
  if (unit === 'money') return largest === 0 ? 1 : Math.max(0.01, decadeAbove(largest))
  return largest <= 1 ? 1 : Math.ceil(decadeAbove(largest) - 1e-9)
}

export interface Scale {
  /** The value at the top of the axis. */
  top: number
  /** Where a value stands on the axis as a share of its height, from 0 at zero to 1 at the top. What is no number stands at zero. */
  share(value: number): number
}

/** A linear scale from zero to the round number at or above the largest value. */
export function linearScale(largest: number, unit: ChartUnit = 'count'): Scale {
  const top = roundAbove(largest, unit)
  return {
    top,
    share: (value) => (Number.isFinite(value) && value > 0 ? Math.min(1, value / top) : 0),
  }
}

/** The largest number in some lists of values; 0 when there is none. */
export function largestOf(lists: Iterable<readonly number[] | undefined>): number {
  let largest = 0
  for (const list of lists) {
    if (!list) continue
    for (const value of list) if (Number.isFinite(value) && value > largest) largest = value
  }
  return largest
}
