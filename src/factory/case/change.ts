import { formatAverage, formatMoney, formatSpan } from '../words/format'
import { aDayFigure } from '../words/perDay'

/**
 * A change in the page's own words: "about 9 days sooner", "19 more a day", "about $402 less". Said only where
 * both sides measure the same thing (the page decides that). NO FALSE EXACTNESS: the difference from a number of
 * today is said in that number's unit, rounded as that number reads, with "about" where the rounding moved it:
 * "9 days" less 1 h is "about 9 days sooner", never "8.96 days". `formatDelta` is not called: it takes a
 * measure of a run and writes a signed figure, and a rate a day is no measure. Pure.
 */
export type Changed = 'leadTime' | 'perDay' | 'cost' | 'peopleTime'

export interface Change {
  say: string
  /** The difference alone, as it is printed: "$402"; null where the two read the same. */
  by: string | null
  /** True where the factory's side is the better one; null where the two read the same. */
  better: boolean | null
}

/** The word after the figure where the factory's number is the lower one, and where it is the higher one. */
const WORDS: Readonly<Record<Changed, { lower: string; higher: string; lowerIsBetter: boolean }>> = {
  leadTime: { lower: 'sooner', higher: 'later', lowerIsBetter: true },
  perDay: { lower: 'fewer a day', higher: 'more a day', lowerIsBetter: false },
  cost: { lower: 'less', higher: 'more', lowerIsBetter: true },
  peopleTime: { lower: 'less', higher: 'more', lowerIsBetter: true },
}

/**
 * People's time as the page says it: hours of a person's work. From a day up it stays in hours ("36 h"), never
 * "1.5 days": a day of people's time reads as a working day, and the page's days are of 24 hours.
 */
export function peopleSpan(seconds: number): string {
  return seconds < 86_400 ? formatSpan(seconds) : `${formatAverage(seconds / 3600)} h`
}

const SAY: Readonly<Record<Changed, (value: number) => string>> = {
  leadTime: formatSpan,
  perDay: (value) => aDayFigure(value, 1),
  cost: formatMoney,
  peopleTime: peopleSpan,
}

/** How many of the measure's own unit one of the unit a text is said in holds: "9 days" is said in days of 86,400 seconds. */
const UNITS: ReadonlyArray<[RegExp, number]> = [[/ days?$/, 86_400], [/ h$/, 3600], [/ min$/, 60]]

/** The smallest step a number shows as it reads: "9 days" a day, "1.5 h" a tenth of an hour, "$410" a dollar, "$1.52" a cent. */
function stepOf(text: string): number {
  const unit = UNITS.find(([ends]) => ends.test(text))?.[1] ?? 1
  const decimals = /\.(\d+)/.exec(text)?.[1].length ?? 0
  return unit / 10 ** decimals
}

export function changeWords(what: Changed, today: number, factory: number): Change {
  const say = SAY[what]
  const step = stepOf(say(today))
  const exact = Math.abs(today - factory)
  const rounded = Math.round(exact / step) * step
  if (rounded === 0) return { say: 'about the same', by: null, better: null }
  const words = WORDS[what]
  const lower = factory < today
  const moved = Math.abs(rounded - exact) > step * 1e-6
  const by = say(rounded)
  return { say: `${moved ? 'about ' : ''}${by} ${lower ? words.lower : words.higher}`, by, better: lower === words.lowerIsBetter }
}
