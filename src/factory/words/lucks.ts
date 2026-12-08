import type { Seconds } from '../../model/types'
import { formatCount, formatSpan } from './format'

/**
 * How a count of lucks is said (the owner's feature "lucks"): a count is a count with its noun, never a share,
 * never "37/40", never "always" or "never". Pure: no React, no stores.
 */

/** A count of lucks with its noun: "37 of 40 runs", "all 40 runs", "none of 40 runs". */
export function lucksOf(n: number, of: number): string {
  const noun = of === 1 ? 'run' : 'runs'
  if (n >= of) return `all ${formatCount(of)} ${noun}`
  if (n <= 0) return `none of ${formatCount(of)} ${noun}`
  return `${formatCount(n)} of ${formatCount(of)} ${noun}`
}

/** The same count where the sentence has already named the lucks: "37", "all 40", "none". */
export function lucksCount(n: number, of: number): string {
  if (n >= of) return `all ${formatCount(of)}`
  if (n <= 0) return 'none'
  return formatCount(n)
}

/** The numbers of some lucks: "19, 32"; past `most` of them, "1, 2, 3 and 7 more". */
export function luckNumbers(seeds: readonly number[], most: number = Infinity): string {
  if (seeds.length <= most) return seeds.join(', ')
  return `${seeds.slice(0, most).join(', ')} and ${formatCount(seeds.length - most)} more`
}

/** Some lucks by their numbers: "run 17", "runs 4, 15, 20"; past `most` of them, "runs 1, 2, 3 and 7 more". */
export function lucksNamed(seeds: readonly number[], most: number = Infinity): string {
  return `${seeds.length === 1 ? 'run' : 'runs'} ${luckNumbers(seeds, most)}`
}

/** One luck by its number where a line or a button begins with it: "Run 1". */
export function runNamed(seed: number): string {
  return `Run ${seed}`
}

/**
 * Two lengths of time as one range: "3.1 to 7.1 days", "2.3 to 3.1 h", and "45 min to 1.2 h" where the two are
 * said in two units. Where the two read the same, the one length: "8 h".
 */
export function spanRange(least: Seconds, most: Seconds): string {
  const a = formatSpan(least)
  const b = formatSpan(most)
  if (a === b) return a
  const [numberA, unitA] = a.split(' ')
  const [, unitB] = b.split(' ')
  const days = (unit: string | undefined): boolean => unit === 'day' || unit === 'days'
  return unitA !== undefined && (unitA === unitB || (days(unitA) && days(unitB))) ? `${numberA} to ${b}` : `${a} to ${b}`
}
