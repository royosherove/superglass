import type { Seconds } from '../../model/types'
import { FACTORY_LIMITS } from '../../model/fileLimits'
import { clean, DIGITS, held, readNumber } from './typed'

/**
 * What a person types into a row, read in one place (docs/design/ai-factory-spec.md, 8.4): a time, a rate, a sum
 * of money, a share. Times, money and shares are SAID by `format.ts` and `names.ts`, a rate by `rate.ts`; this
 * file reads what those say, and more. Pure: no React, no stores.
 *
 * Every parser answers null for what cannot be read, and for a number below zero: 0 means something in most
 * rows ("no limit", "never", "for ever"), so a slip of the hand must not become it. A number beyond the most a
 * file may hold is held to that (`FACTORY_LIMITS`), as the file would hold it after a reload.
 */

const MINUTE = 60
const HOUR = 3600
const DAY = 86_400

/** What each unit of time is called, in seconds. A year is the longest time a file may hold: 366 days. */
const SPAN_UNITS: Readonly<Record<string, number>> = (() => {
  const units: Record<string, number> = {}
  const name = (seconds: number, ...names: string[]): void => {
    for (const each of names) units[each] = seconds
  }
  name(0.001, 'ms', 'millisecond', 'milliseconds')
  name(1, 's', 'sec', 'secs', 'second', 'seconds')
  name(MINUTE, 'm', 'min', 'mins', 'minute', 'minutes')
  name(HOUR, 'h', 'hr', 'hrs', 'hour', 'hours')
  name(DAY, 'd', 'day', 'days')
  name(7 * DAY, 'w', 'wk', 'wks', 'week', 'weeks')
  name(30 * DAY, 'mo', 'month', 'months')
  name(FACTORY_LIMITS.seconds, 'y', 'yr', 'yrs', 'year', 'years')
  return units
})()

/** What 0 reads as in the rows that hold a time and a sum of money: typed back, it is 0. */
const NO_TIME: readonly string[] = ['for ever', 'forever', 'never', 'only when asked', 'no limit', 'none']
const NO_MONEY: readonly string[] = ['no limit', 'nothing', 'none', 'free']

/** One part of a time: a number and its unit ("20 min", "1.5h"), or "a day", "an hour" with the unit in full. */
const SPAN_PART = new RegExp(String.raw`^(?:(an?) (?=[a-z]{3})|(${DIGITS}) ?)([a-z]+)?`)

/**
 * A time as it is typed: "90s", "20 min", "1.5h", "2 days", "6m", "1 week", "1 h 30 min", "a year and a day".
 * A number alone is seconds. Null for what cannot be read. `max`: the most the row holds.
 */
export function parseSpan(text: string, max: Seconds = FACTORY_LIMITS.seconds): Seconds | null {
  const said = clean(text)
  if (said === '') return null
  if (NO_TIME.includes(said)) return 0
  // "1 h and 30 min", "1 h, 30 min": what joins two parts is not part of either.
  let rest = said
    .replace(/\band\b|\+/g, ' ')
    .replace(/,(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  let total = 0
  let parts = 0
  let bare = false
  while (rest !== '') {
    const found = SPAN_PART.exec(rest)
    if (!found) return null
    const article = found[1] !== undefined
    const count = article ? 1 : readNumber(found[2])
    if (count === null) return null
    const unit = found[3]
    if (unit === undefined) {
      if (article) return null
      bare = true
      total += count
    } else {
      if (!Object.hasOwn(SPAN_UNITS, unit)) return null
      total += count * SPAN_UNITS[unit]
    }
    parts++
    rest = rest.slice(found[0].length).trim()
  }
  // A number with no unit is seconds only when it stands alone: "1 h 30" is not a time.
  if (parts === 0 || (bare && parts > 1)) return null
  return held(total, max, 3)
}

/** A rate as it is said and typed: how many, then "a", "an", "per", "every" or a stroke, then one unit of time. */
const RATE = new RegExp(String.raw`^(${DIGITS}) ?(?:an? |per |every |\/ ?)([a-z]+)$`)

/**
 * A rate as it is typed into the row "Every" (8.4), as the time between two arrivals: "2 an hour" is 30 min, "10
 * a day" 2.4 h, "3 per minute" 20 s, "1 a week" a week. It reads back what `formatRate` says ("54 a day", "5.8 an
 * hour", "60,000 a day", "0.033 a day"), and none in any time ("0 a day") is 0, which the row reads as "Only
 * when asked". Null for what is not a rate: a time ("20 min", "an hour") is `parseSpan`'s. A rate above nothing
 * is never read as none, and the time is held to the longest a file may hold.
 */
export function parseRate(text: string): Seconds | null {
  const found = RATE.exec(clean(text))
  if (!found || !Object.hasOwn(SPAN_UNITS, found[2])) return null
  const count = readNumber(found[1])
  if (count === null) return null
  if (count === 0) return 0
  return held(Math.max(SPAN_UNITS[found[2]] / count, 0.001), FACTORY_LIMITS.seconds, 3)
}

const MONEY = new RegExp(String.raw`^(\$|usd)? ?(${DIGITS}) ?(\$|usd|dollars?|c|¢|cents?|k)?$`)

/** What a row says after its sum (8.4): "$0.90 a visit", "$0.50 an hour", "$500 in a run", "$1.76 each". Typed back, it is the sum. */
const MONEY_FOR = / (a visit|an hour|in a run|each)$/

/**
 * A sum of money as it is typed: "$0.90", "0.9", "$1,250", "90c", "1.5k"; and with what the row says after it,
 * "$0.90 a visit". Null for what cannot be read. `max`: the most the row holds.
 */
export function parseMoney(text: string, max: number = FACTORY_LIMITS.money): number | null {
  const said = clean(text).replace(MONEY_FOR, '')
  if (said === '') return null
  if (NO_MONEY.includes(said)) return 0
  const found = MONEY.exec(said)
  if (!found) return null
  const amount = readNumber(found[2])
  if (amount === null) return null
  const after = found[3]
  // "$90c" says two things.
  if (found[1] !== undefined && after !== undefined && after !== 'k') return null
  const scale = after === 'k' ? 1000 : after === 'c' || after === '¢' || after === 'cent' || after === 'cents' ? 0.01 : 1
  return held(amount * scale, max, 6)
}

const SHARE = new RegExp(String.raw`^(${DIGITS}) ?(%|percent|per cent)?$`)
const SHARE_OF = new RegExp(String.raw`^(${DIGITS}) ?(?:in|of|out of|\/) ?(${DIGITS})$`)

/** What a row says around its share (8.4): "10% of visits", "In 100% of visits". Typed back, it is the share. */
const SHARE_OF_VISITS = /^(?:in )?(.*?) of (?:the )?visits$/

/**
 * A share as it is typed: "70%", "70", "0.7", "1 in 3"; and with what the row says around it, "10% of visits".
 * A number up to 1 with no sign is the share itself, a larger one a percentage. Null for what cannot be read;
 * more than the whole is the whole.
 */
export function parseShare(text: string): number | null {
  const said = clean(text).replace(SHARE_OF_VISITS, '$1')
  if (said === '') return null
  if (said === 'never') return 0
  if (said === 'always') return 1
  const of = SHARE_OF.exec(said)
  if (of) {
    const some = readNumber(of[1])
    const all = readNumber(of[2])
    return some === null || all === null || all === 0 ? null : held(some / all, 1, 6)
  }
  const found = SHARE.exec(said)
  if (!found) return null
  const value = readNumber(found[1])
  if (value === null) return null
  return held(found[2] !== undefined || value > 1 ? value / 100 : value, 1, 6)
}
