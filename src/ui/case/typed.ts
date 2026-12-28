import { formatCount, parseMoney, parseSpan } from '../../factory/words'
import { clean, readNumber } from '../../factory/words/typed'
import { TODAY_LIMITS, TODAY_NUMBERS } from '../../model/today'
import type { Today, TodayNumber } from '../../model/today'
import { MONEY_HINT, mostSays, NO_UNIT, NOT_A_NUMBER, NOT_A_TIME, NOT_MONEY, NOT_WHOLE, NUMBER_HINT, TIME_HINT, TWO_WAYS, WHOLE_HINT } from './words'

/**
 * The form of the business case as text: each number as a person types it ("9 days", "36 h", "410"), read as
 * Build's "Takes" and "Costs" are read, and written into its field as THE FIGURE THAT IS KEPT, never as the page
 * rounds it: a kept 40 h opens as "40 h" (the page's "1.7 days" would be read back as 40.8 h), so that opening
 * the dialog changes no number. ONE reader of a number for every field (`readNumber`: "2,5" and "2.5" are two
 * and a half, "1,250" a thousand and more), and NOTHING IS CUT TO A BOUND: what the page cannot take is refused
 * in a sentence, so that the page never prints as the client's own figure a number the client did not type. Pure.
 */
export type Typed = Record<TodayNumber | 'from' | 'kept', string>

/** How one kind of number is read, written, and what its field says. */
interface Kind {
  /** The number as it was typed, never held to a bound; null for what is none; a sentence where the kind itself refuses it. */
  read: (text: string) => number | string | null
  /** A figure as its field holds it: a text that `read` reads back to exactly that figure. */
  say: (value: number) => string
  hint: string
  /** What the field says of a text that is no number of its kind over nothing. */
  wrong: string
}

/** A point before exactly three digits ("1.000", "12.500 h"): a thousand as a European writes it, or a decimal. */
const READ_TWO_WAYS = /(?<![\d.,])[1-9]\d{0,2}(\.\d{3})+(?!\d)/

const plain = (text: string): number | null => readNumber(clean(text))
/** A number alone names no unit, and a client's "9" is never nine seconds: the field asks for the unit. */
const time = (text: string): number | string | null => (plain(text) !== null ? NO_UNIT : parseSpan(text, Infinity))
const whole = (text: string): number | string | null => {
  const value = plain(text)
  return value !== null && !Number.isInteger(value) ? NOT_WHOLE : value
}

/** A number with every digit it has, its thousands grouped ("1,250.75"), and never as a text the form itself would ask about. */
function digits(value: number): string {
  const [integer, ...decimals] = String(value).split('.')
  const text = [formatCount(Number(integer)), ...decimals].join('.')
  return READ_TWO_WAYS.test(text) ? `${text}0` : text
}

/** The units a time is written in, largest first, each in seconds. A day is of 24 hours, as on the page. */
const TIME_UNITS: ReadonlyArray<readonly [name: string, seconds: number]> = [
  ['days', 86_400],
  ['h', 3600],
  ['min', 60],
]

/**
 * A time as its field holds it: in the largest unit it fills that says it with one decimal at the most, as the
 * page writes a time, but NEVER ROUNDED ("9 days", "1.5 days", "40 h", "100 min"). What no such unit says is
 * said in seconds, with every digit.
 */
const sayTime =
  (units: typeof TIME_UNITS) =>
  (value: number): string => {
    for (const [name, seconds] of units) {
      const count = digits(value / seconds)
      const text = count === '1' && name === 'days' ? '1 day' : `${count} ${name}`
      if (value >= seconds && /^[\d,]+(\.\d)?$/.test(count) && time(text) === value) return text
    }
    return `${digits(value)} s`
  }

/** A sum as its field holds it: whole, or with its cents ("$1,250.75", "$0.50"), or with every digit of what is finer. */
const sayMoney = (value: number): string => `$${digits(value).replace(/\.\d$/, (tenths) => `${tenths}0`)}`

const TIME: Kind = { read: time, say: sayTime(TIME_UNITS), hint: TIME_HINT, wrong: NOT_A_TIME }
/** People's time is hours of a person's work at the most, as the page says it: its day would read as a working day. */
const PEOPLE_TIME: Kind = { ...TIME, say: sayTime(TIME_UNITS.slice(1)) }
const MONEY: Kind = { read: (text) => parseMoney(text, Infinity), say: sayMoney, hint: MONEY_HINT, wrong: NOT_MONEY }
const NUMBER: Kind = { read: plain, say: digits, hint: NUMBER_HINT, wrong: NOT_A_NUMBER }
const WHOLE: Kind = { ...NUMBER, read: whole, hint: WHOLE_HINT }

export const FIELD_KINDS: Readonly<Record<TodayNumber, Kind>> = { leadTime: TIME, perDay: NUMBER, costPerDone: MONEY, peopleTime: PEOPLE_TIME, personHour: MONEY, workingDays: WHOLE }

/** The form as the file fills it: an empty field where nothing was given. */
export function typedOf(today: Today): Typed {
  const typed: Typed = { leadTime: '', perDay: '', costPerDone: '', peopleTime: '', personHour: '', workingDays: '', from: today.from ?? '', kept: today.kept ?? '' }
  for (const field of TODAY_NUMBERS) {
    const value = today[field]
    if (value !== undefined) typed[field] = FIELD_KINDS[field].say(value)
  }
  return typed
}

/** The form over a drawing: the fields that were typed in, and every other field as the drawing has it. */
export function typedOver(today: Today, written: Partial<Typed>): Typed {
  return { ...typedOf(today), ...written }
}

/** One field's text as its number, or the sentence that says why the field does not take it. */
function taken(field: TodayNumber, text: string): number | string {
  const kind = FIELD_KINDS[field]
  if (READ_TWO_WAYS.test(clean(text))) return TWO_WAYS
  const value = kind.read(text)
  if (typeof value === 'string') return value
  if (value === null || !(value > 0)) return kind.wrong
  return value > TODAY_LIMITS[field] ? mostSays(kind.say(TODAY_LIMITS[field])) : value
}

/**
 * What the form says of today, and for each field that does not take its text the sentence that says why, in the
 * form's order. An empty field gives nothing and is not wrong. `inFile`: today as the file holds it. A FIELD THAT
 * STILL SAYS THE FILE'S FIGURE IS THAT FIGURE, also one finer than the form reads (written by another door): a
 * form nobody typed in changes nothing.
 */
export function todayTyped(typed: Typed, inFile: Today): { today: Today; wrong: Map<TodayNumber, string> } {
  const today: Today = {}
  const wrong = new Map<TodayNumber, string>()
  for (const field of TODAY_NUMBERS) {
    if (typed[field].trim() === '') continue
    const kept = inFile[field]
    const value = kept !== undefined && typed[field] === FIELD_KINDS[field].say(kept) ? kept : taken(field, typed[field])
    if (typeof value === 'string') wrong.set(field, value)
    else today[field] = value
  }
  if (typed.from.trim() !== '') today.from = typed.from
  if (typed.kept !== '') today.kept = typed.kept
  return { today, wrong }
}
