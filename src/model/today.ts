import { CLEANED_SAYS, cleanText, cutTo, feedsAsBlanks, withSingleSpaces } from './line'
import type { ID, Seconds } from './types'

/**
 * What a change takes and costs TODAY, before the factory that is drawn: the left column of the business case
 * (src/factory/case). The client's own numbers as an architect types them in a workshop ("how long does a change
 * take you today, how many a day, what does one cost"), or a kept run that IS today (the factory as it was drawn
 * before the agents came). Kept in the file as `FactoryDoc.today`; absent while nothing was given. Pure.
 */
export interface Today {
  /** From asked for to done, in seconds of whole days of 24 hours, nights and weekends counted. */
  leadTime?: Seconds
  /** Changes done a day. */
  perDay?: number
  /** What one change costs, in dollars. */
  costPerDone?: number
  /** People's time one change takes, in seconds. */
  peopleTime?: Seconds
  /** What an hour of a person costs, in dollars: prices people's time on the page where a shape has no price of its own. */
  personHour?: number
  /** Who gave these numbers. */
  from?: string
  /** The kept run (`FactoryDoc.kept`) that is today: it gives lead time, cost and people's time; the typed numbers fill the rest. */
  kept?: ID
  /** Working days of a year: with it the page says one line by the year. */
  workingDays?: number
}

/** The fields that are numbers, in the order the form asks them. */
export const TODAY_NUMBERS = ['leadTime', 'perDay', 'costPerDone', 'peopleTime', 'personHour', 'workingDays'] as const
export type TodayNumber = (typeof TODAY_NUMBERS)[number]

/** The four numbers that say what today is: one of them, or a kept run, and there is a page. */
const TODAY_GIVEN: readonly TodayNumber[] = ['leadTime', 'perDay', 'costPerDone', 'peopleTime']

/** The most each number may be (a time is a year at the most, as a run counts one), and the characters of the name. */
export const TODAY_LIMITS: Readonly<Record<TodayNumber | 'from', number>> = {
  leadTime: 366 * 86_400,
  perDay: 1_000_000,
  costPerDone: 1_000_000_000,
  peopleTime: 366 * 86_400,
  personHour: 1_000_000_000,
  workingDays: 366,
  from: 120,
}

/** What each field is called, in the form and in a warning. */
export const TODAY_NAMES: Readonly<Record<keyof Today, string>> = {
  leadTime: 'A change takes',
  perDay: 'Changes done a day',
  costPerDone: 'A change costs',
  peopleTime: "People's time a change",
  personHour: 'An hour of a person costs',
  from: 'Who gave these numbers',
  kept: 'A kept run as today',
  workingDays: 'Working days a year',
}

/** A factory part as far as today is read: the field may be absent. */
interface WithToday {
  today?: Today
  kept?: ReadonlyArray<{ id: ID }>
}

/** What was given for today; an empty object where nothing was. THE ONE WAY the field is read. */
export function todayOf(factory: WithToday | undefined): Today {
  return factory?.today ?? {}
}

/** True where a number of today or a kept run is given: without one there is no page. */
export function givesToday(today: Today): boolean {
  return today.kept !== undefined || TODAY_GIVEN.some((field) => today[field] !== undefined)
}

/** A number as it is kept: finite, over nothing, within its limit; working days are whole. Undefined: not kept. */
function keptNumber(field: TodayNumber, value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || !(value > 0) || value > TODAY_LIMITS[field]) return undefined
  return field === 'workingDays' ? Math.max(1, Math.round(value)) : value
}

/** Words on one line, trimmed. */
const onOneLine = (words: string): string => withSingleSpaces(words).trim()

/** The name before it is cut: cleaned as every line of a diagram is, on one line. */
const tidiedName = (words: string): string => onOneLine(cleanText(feedsAsBlanks(words), 'line'))

/** The name as it is kept: tidied and cut at its limit, at a whole letter. */
function keptName(words: string): string {
  return cutTo(tidiedName(words), TODAY_LIMITS.from).trim()
}

/** Today as it is kept: each number within its limit, an empty field left out; undefined where nothing is left. */
export function tidyToday(typed: Today): Today | undefined {
  const today: Today = {}
  for (const field of TODAY_NUMBERS) {
    const value = keptNumber(field, typed[field])
    if (value !== undefined) today[field] = value
  }
  const from = keptName(typed.from ?? '')
  if (from !== '') today.from = from
  if (typed.kept !== undefined && typed.kept !== '') today.kept = typed.kept
  return Object.keys(today).length > 0 ? today : undefined
}

/** Writes today into a factory part in hand (a draft of the store): the field is absent where nothing was given. */
export function setToday(factory: WithToday, typed: Today): void {
  const today = tidyToday(typed)
  if (today === undefined) delete factory.today
  else factory.today = today
}

/**
 * Today as a file says it, read from whatever stands there. It never throws: what is no object is left out; a
 * number that is no number over nothing within its limit is left out with a warning; a name past its limit is
 * cut; a name from which the cleaning of a line takes more than white space is kept clean with a warning that
 * says none of its words; a
 * kept run that the file does not hold is left out with a warning.
 */
export function readToday(raw: unknown, kept: ReadonlyArray<{ id: ID }>, warn: (note: string) => void): Pick<WithToday, 'today'> {
  if (raw === undefined || raw === null) return {}
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    warn('The numbers of today were no object: left out.')
    return {}
  }
  const said = raw as Record<string, unknown>
  const typed: Today = {}
  for (const field of TODAY_NUMBERS) {
    if (said[field] === undefined) continue
    const value = keptNumber(field, said[field])
    if (value === undefined) warn(`The numbers of today: "${TODAY_NAMES[field]}" was no number over 0 within its limit: left out.`)
    else typed[field] = value
  }
  if (typeof said.from === 'string') {
    typed.from = said.from
    if (tidiedName(said.from) !== onOneLine(said.from)) warn(`The numbers of today: "${TODAY_NAMES.from}" ${CLEANED_SAYS}.`)
  } else if (said.from !== undefined) warn(`The numbers of today: "${TODAY_NAMES.from}" was no text: left out.`)
  if (typeof said.kept === 'string' && kept.some((run) => run.id === said.kept)) typed.kept = said.kept
  else if (said.kept !== undefined) warn('The numbers of today named a kept run that this file does not hold: left out.')
  const today = tidyToday(typed)
  return today === undefined ? {} : { today }
}
