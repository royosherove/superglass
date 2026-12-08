import type { Seconds } from '../../model/types'
import { formatCount } from './format'

/**
 * A rate in words (docs/design/ai-factory-spec.md, 10.5): by the hour when the run lasts two days or less or
 * the rate is over 100 a day, else by the day; two rates of one sentence share the unit of the larger. Pure: no
 * React, no stores.
 */

const HOUR = 3600
const DAY = 86_400

/** A number with at most `places` decimals and no zeros trailing after them: 5.8, 5, 0.033. */
function decimals(value: number, places: number): string {
  const text = value.toFixed(places)
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text
}

/** The unit a rate is said in: by the hour when the run lasts two days or less or the rate is over 100 a day, else by the day. */
export function rateUnit(runLength: Seconds, perDay: number): 'hour' | 'day' {
  return runLength <= 2 * DAY || perDay > 100 ? 'hour' : 'day'
}

/**
 * So many in so long, as a rate: "54 a day", "5.8 an hour". Whole from ten of its unit up ("60,000 a day"), one
 * decimal under ten ("2.5 an hour"), and under one the two figures that say something ("0.5 a day", "0.033 a
 * day": one arrival in a month is not none). Nothing in no time, or in a time that is not one, is "0 a day".
 * `unit`: said in that one, for the second rate of a sentence; else the unit of the rule above.
 */
export function formatRate(count: number, over: Seconds, unit: 'hour' | 'day' = rateUnit(over, over > 0 ? (count / over) * DAY : 0)): string {
  const words = unit === 'hour' ? 'an hour' : 'a day'
  if (!Number.isFinite(count) || !Number.isFinite(over) || !(over > 0) || !(count > 0)) return `0 ${words}`
  const value = (count / over) * (unit === 'hour' ? HOUR : DAY)
  const text = value < 0.995 ? decimals(Number(value.toPrecision(2)), 6) : value < 9.95 ? decimals(value, 1) : formatCount(Math.round(value))
  return `${text} ${words}`
}

/** Two rates of one sentence, in the unit of the larger: ["72 a day", "24 a day"]. */
export function formatRates(a: number, b: number, over: Seconds): [string, string] {
  const larger = Math.max(Number.isFinite(a) ? a : 0, Number.isFinite(b) ? b : 0)
  const unit = rateUnit(over, over > 0 ? (larger / over) * DAY : 0)
  return [formatRate(a, over, unit), formatRate(b, over, unit)]
}
