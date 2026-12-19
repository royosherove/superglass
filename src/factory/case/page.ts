import { dayWords } from '../../api/document/words'
import { whyCut } from '../../api/runCut'
import { factoryOf, loadWords } from '../../model/factory'
import { notMeantToRun } from '../../model/notMeantToRun'
import { givesToday, todayOf } from '../../model/today'
import type { ArchDocument, FactoryRun } from '../../model/types'
import { NAME } from '../../name.mjs'
import { readRun } from '../engine'
import type { FactoryGraph } from '../engine'
import { MARKED_LINE } from '../picture'
import { numbersNobodySet, verdict, verdictText } from '../simulate'
import { cannotSay } from '../waits'
import { formatAverage, formatCount, formatMoney, formatSpan } from '../words/format'
import { aDayFigure } from '../words/perDay'
import { after } from './after'
import type { After } from './after'
import { before, BEFORE_NUMBERS } from './before'
import type { Before, BeforeNumber, Source } from './before'
import { changeWords, peopleSpan } from './change'
import type { Change, Changed } from './change'
import { rateSaid } from './rate'

/**
 * The business case on one page, AS DATA: today against the factory as drawn, for one change, with what it
 * rests on said on the page. THE one function: the dialog's picture, the PDF page, the slide and the text are
 * written from its answer, so the same drawing and day give the same page by every door. It prints no gain the
 * drawing does not show (./rate, ./change) and no difference in money between a cost with people in it and one
 * without. No id is in any text. Pure: the moment is handed in.
 */

/** A part of a cell: a figure, drawn large, or the words beside it. */
export interface CasePart {
  text: string
  figure: boolean
}

export interface CaseRow {
  id: 'leadTime' | 'perDay' | 'cost' | 'peopleTime'
  name: string
  /** Today's figure; null where it was not given. */
  today: string | null
  /** In a word, where today's figure comes from: "given" or "a kept run"; null where it was not given. */
  todayFrom: string | null
  /** With the factory: figures and the words beside them, in reading order. */
  factory: CasePart[]
  /** The change in words, a note in its place, or neither. */
  change: string | null
  /** True where the factory's side is the better one; null where no change is said. */
  better: boolean | null
}

export interface CasePage {
  /** "Business case: AI software factory". */
  title: string
  /** Who it is for and the day: "Northwind, 27 November 2026". */
  stamp: string
  /** The scenario and its load. */
  about: string
  /** The two columns: their heads and, in one word, where each one's figures come from. */
  today: { head: string; from: string }
  factory: { head: string; from: string }
  rows: CaseRow[]
  restsOn: string
  /** What the page rests on: nine lines at the most. */
  lines: string[]
  foot: string
}

/** A page, or the one sentence that says why there is none. */
export type CaseAnswer = { page: CasePage } | { missing: string }

export interface CaseTold {
  /** The moment the page is made, as ISO text. */
  made: string
  /** Who the page is for. */
  for?: string
}

export const CASE_TITLE = 'Business case'
export const NO_TODAY = 'Type what a change takes today, or choose a kept run.'
const RESTS_ON = 'What this rests on'
const FOOT = `Made from the drawing with ${NAME.display}`
const NOT_GIVEN = 'not given'
/** What stands where a gain would, of a run that says 0 s or $0: no number is set to say a gain from. */
const NO_TIME = 'no gain is said: no time is set on the shapes this work passes'
const NO_COST = 'no gain is said: no cost is set on the shapes this work passes'
const NO_PEOPLE_TIME = 'no gain is said: no time of people is set on the shapes this work passes'

const ROW_NAMES: Readonly<Record<CaseRow['id'], string>> = {
  leadTime: 'Lead time of a change',
  perDay: 'Changes done a day',
  cost: 'Cost of a change',
  peopleTime: "People's time a change",
}

/** How a number of today is named in the line that says where it comes from. */
const SOURCE_NAMES: Readonly<Record<BeforeNumber, string>> = { leadTime: 'lead time', perDay: 'changes a day', costPerDone: 'cost', peopleTime: "people's time" }

const figure = (text: string): CasePart => ({ text, figure: true })
const words = (text: string): CasePart => ({ text, figure: false })

/** Why a drawing has no page before any run is asked for: it is marked as not meant to run, or today is not given. Null: it may have one. */
export function caseMissing(doc: ArchDocument): string | null {
  if (notMeantToRun(doc)) return MARKED_LINE
  // A kept run that ended too big gives nothing of today: with no number typed either, today is not given, and the page says how that run ended.
  const today = before(doc)
  if (today.keptCut !== undefined && BEFORE_NUMBERS.every((id) => today.numbers[id] === null)) return `${NO_TODAY} ${whyCut(today.keptCut, 'kept')}`
  return givesToday(todayOf(factoryOf(doc))) ? null : NO_TODAY
}

/** "a, b and c", with a capital first letter. */
function listed(names: readonly string[]): string {
  const list = names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return list.charAt(0).toUpperCase() + list.slice(1)
}

const givenBy = (from: string | undefined): string => (from ? `as given by ${from}` : 'nobody is named as their source')

/** Line 1: where each of today's numbers comes from, number by number where they differ; and of a kept run that gave none because it ended too big, how it ended. */
function sourceLine(today: Before): string {
  const from = sourceOfEach(today)
  return today.keptCut === undefined ? from : `${from} ${whyCut(today.keptCut, 'kept')}`
}

function sourceOfEach(today: Before): string {
  const said = BEFORE_NUMBERS.filter((id) => today.numbers[id] !== null)
  const kept = said.filter((id) => today.numbers[id]?.source.by === 'kept')
  const typed = said.filter((id) => today.numbers[id]?.source.by === 'typed')
  if (kept.length === 0) return today.from ? `Today's numbers: given by ${today.from}.` : "Today's numbers were typed; nobody is named as their source."
  const run = today.numbers[kept[0]]?.source as Extract<Source, { by: 'kept' }>
  const ofRun = `${listed(kept.map((id) => SOURCE_NAMES[id]))}: the run '${run.name}', kept on ${dayWords(run.keptAt)}, of the drawing as it was then.`
  return typed.length === 0 ? ofRun : `${ofRun} ${listed(typed.map((id) => SOURCE_NAMES[id]))}: typed, ${givenBy(today.from)}.`
}

/** In a word, where a number of today comes from. */
const SOURCE_WORDS: Readonly<Record<Source['by'], string>> = { typed: 'given', kept: 'a kept run' }

/** In one word under the head TODAY, where the column comes from. */
function todayFrom(today: Before): string {
  const sources = new Set(BEFORE_NUMBERS.map((id) => today.numbers[id]?.source.by).filter((by) => by !== undefined))
  if (!sources.has('kept')) return SOURCE_WORDS.typed
  return sources.has('typed') ? `${SOURCE_WORDS.typed} and ${SOURCE_WORDS.kept}` : SOURCE_WORDS.kept
}

/** Line 2: that the right column is simulated, by which run, and what one run cannot tell (the constraint's own sentence, after its "One run."). */
function simulatedLine(run: FactoryRun, graph: FactoryGraph, factory: After): string {
  const tried = factory.whatIf ? `, with "${factory.whatIf}" tried: a change that is not in the drawing` : ''
  const oneRun = cannotSay(run, graph).find((line) => line.startsWith(ONE_RUN))
  return `With the factory: simulated, run ${formatCount(factory.seed)}${tried}.${oneRun ? ` ${oneRun.slice(ONE_RUN.length)}` : ''}`
}
const ONE_RUN = 'One run. '

const dayCount = (days: number): string => (Math.abs(days - 1) < 0.005 ? 'a working day' : `${formatAverage(days)} working days`)

/** The cost row's right side and its change, and line 6 of what the page rests on (people's price). */
function costSaid(today: Before, factory: After): { parts: CasePart[]; sum: number | null; change: Change | null; line: string | null } {
  const { split } = factory
  const given = today.numbers.costPerDone
  // A sum of nothing is no number to say a gain from (the row says so in the gain's place).
  const change = (sum: number): Change | null => (given && sum > 0 ? changeWords('cost', given.value, sum) : null)
  const ofWhich = (people: number): CasePart[] => (people > 0 ? [words(`of which people ${formatMoney(people)}`)] : [])
  if (split.unpriced > 0 && today.personHour === undefined) {
    // Where some of the people have a price, the money holds theirs too, and the time said beside it is of those who have none.
    const mixed = split.people > 0
    const time = mixed ? split.unpriced / factory.done : factory.peopleTime
    const parts = [figure(formatMoney(factory.costPerDone)), words(mixed ? 'in money and' : 'of machines and'), figure(formatSpan(time)), words(mixed ? 'of people who have no price' : 'of people')]
    const line = mixed ? "Some people's time is counted in hours, not in money: no price an hour is set where they work." : "People's time is counted in hours, not in money: no price an hour is set for them."
    return { parts, sum: null, change: null, line }
  }
  if (split.unpriced > 0 && today.personHour !== undefined) {
    const priced = ((split.unpriced / 3600) * today.personHour) / factory.done
    const sum = factory.costPerDone + priced
    const line = `People's time is priced at ${formatMoney(today.personHour)} an hour, ${today.from ? `as given by ${today.from}` : 'as typed'}.`
    return { parts: [figure(formatMoney(sum)), ...ofWhich(split.people / factory.done + priced)], sum, change: change(sum), line }
  }
  const line = split.anyPeople ? "People's time is priced on the shapes where people work." : null
  return { parts: [figure(formatMoney(factory.costPerDone)), ...ofWhich(split.people / factory.done)], sum: factory.costPerDone, change: change(factory.costPerDone), line }
}

/** A figure as it is printed, read back as the number it shows: the year multiplies what the page says. */
const shown = (figure: string): number => Number(figure.replace(/[^\d.]/g, ''))

/**
 * Line 9, only where working days of a year are typed: the year as the multiplication it is, of the figures as they
 * are shown. People's hours only where the people's row says a gain, money only where the cost row says one.
 */
function yearLine(today: Before, factory: After, stream: boolean, cost: Change | null): string | null {
  const days = today.workingDays
  if (days === undefined || !stream) return null
  const aDay = aDayFigure(factory.done, factory.days)
  const changes = Math.round(days * shown(aDay))
  const count = formatCount(changes)
  const said = [`${formatCount(days)} working days x ${aDay} changes a day = ${count} changes`]
  const people = today.numbers.peopleTime
  const hours = people && factory.peopleTime > 0 ? formatAverage((people.value - factory.peopleTime) / 3600) : '0'
  if (shown(hours) > 0 && !hours.startsWith('-')) said.push(`${count} x ${hours} h of people's time less each = ${formatCount(Math.round(changes * shown(hours)))} h less`)
  if (cost?.better === true && cost.by !== null) said.push(`${count} x ${cost.by} of cost less each = ${formatMoney(changes * shown(cost.by))} less`)
  return `By the year: ${said.join('; ')}.`
}

export function casePage(doc: ArchDocument, run: FactoryRun, graph: FactoryGraph, told: CaseTold): CaseAnswer {
  const missing = caseMissing(doc)
  if (missing !== null) return { missing }
  const said = verdict(run, graph, readRun(run, graph))
  const factory = after(run, graph)
  if (factory === null) return { missing: verdictText(said) }
  const today = before(doc)
  const scenario = run.scenario
  const stream = scenario.load === 'stream'
  const side = (id: BeforeNumber, say: (value: number) => string): Pick<CaseRow, 'today' | 'todayFrom'> => {
    const given = today.numbers[id]
    return given ? { today: say(given.value), todayFrom: SOURCE_WORDS[given.source.by] } : { today: null, todayFrom: null }
  }
  const changed = (change: Change | null): Pick<CaseRow, 'change' | 'better'> => ({ change: change?.say ?? null, better: change?.better ?? null })
  /** A gain is said of a figure of the run that is over nothing; a run that says 0 has no number set to say one from. */
  const gain = (what: Changed, id: BeforeNumber, value: number, unset: string): Pick<CaseRow, 'change' | 'better'> => {
    const given = today.numbers[id]
    if (!(value > 0)) return { change: unset, better: null }
    return changed(given ? changeWords(what, given.value, value) : null)
  }

  const lead = today.numbers.leadTime
  const rows: CaseRow[] = [
    {
      id: 'leadTime',
      name: ROW_NAMES.leadTime,
      ...side('leadTime', formatSpan),
      factory: [figure(formatSpan(factory.leadTime.typical)), words(`(${formatSpan(factory.leadTime.slow)} when slow)`)],
      ...gain('leadTime', 'leadTime', factory.leadTime.typical, NO_TIME),
    },
  ]
  const rate = stream ? rateSaid(factory, { kind: said.kind, say: verdictText(said) }, today.numbers.perDay?.value ?? null) : null
  if (rate) {
    rows.push({
      id: 'perDay',
      name: ROW_NAMES.perDay,
      ...side('perDay', (value) => aDayFigure(value, 1)),
      factory: [figure(rate.figure), words(rate.beside)],
      change: rate.change?.say ?? rate.note,
      better: rate.change?.better ?? null,
    })
  }
  const cost = costSaid(today, factory)
  rows.push({ id: 'cost', name: ROW_NAMES.cost, ...side('costPerDone', formatMoney), factory: cost.parts, ...(cost.sum === 0 ? { change: NO_COST, better: null } : changed(cost.change)) })
  rows.push({
    id: 'peopleTime',
    name: ROW_NAMES.peopleTime,
    ...side('peopleTime', peopleSpan),
    factory: [figure(peopleSpan(factory.peopleTime))],
    ...gain('peopleTime', 'peopleTime', factory.peopleTime, NO_PEOPLE_TIME),
  })

  const load = loadWords(doc, scenario)
  const sent = stream ? `${formatCount(factory.started)} changes sent in ${dayCount(factory.days)}` : load
  const usual = numbersNobodySet(doc, graph)
  // Ten places and nine lines at the most: the line of a missing row stands only where the scenario is no stream,
  // the year's line only where it is one.
  const lines: Array<string | null> = [
    sourceLine(today),
    simulatedLine(run, graph, factory),
    stream ? `Assumed: ${aDayFigure(factory.started, factory.days)} changes are sent a working day.${rate?.ending ? ` ${rate.ending}` : ''}` : `Assumed: the work sent is ${load}.`,
    stream ? null : `No row of changes done a day: this scenario sends ${load}, not work that keeps arriving, so it has no rate.`,
    `Lead time is in whole days of 24 hours, nights and weekends counted${lead ? ', on both sides' : ''}; people's time is in hours of work.`,
    usual.unset > 0 ? `${usual.say.replace(/\.$/, '')}: numbers the app assumes for a shape of its kind, not numbers measured${told.for ? ` at ${told.for}` : ''}.` : usual.say,
    cost.line,
    factory.unfinished > 0 ? `Cost of a change holds the ${formatMoney(factory.unfinished)} spent on work that was not finished.` : null,
    'Not in it: what building and running the factory itself costs.',
    yearLine(today, factory, stream, cost.change),
  ]

  return {
    page: {
      title: `${CASE_TITLE}: ${doc.name}`,
      stamp: told.for ? `${told.for}, ${dayWords(told.made)}` : dayWords(told.made),
      about: `${scenario.name}: ${sent}`,
      today: { head: 'Today', from: todayFrom(today) },
      factory: { head: 'With the factory', from: 'simulated' },
      rows,
      restsOn: RESTS_ON,
      lines: lines.filter((line): line is string => line !== null),
      foot: FOOT,
    },
  }
}

/** A row's right side as one line of words: "$1.52 of machines and 5 min of people". */
export function partsText(parts: readonly CasePart[]): string {
  return parts.map((part) => part.text).join(' ')
}

/** A row's left side as words: the figure with where it comes from, or that it was not given. */
export const todayText = (row: CaseRow): string => (row.today === null ? NOT_GIVEN : `${row.today} (${row.todayFrom})`)
