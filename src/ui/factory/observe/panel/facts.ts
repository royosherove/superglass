import { notChecked, whyUnchecked } from '../../../../api/runCut'
import { compareTotals, finalItem, MEASURES, recordEnd, totalMeasure } from '../../../../factory/engine/measures'
import type { CaseSummary, FactoryGraph, MeasureInfo, RunReader, StationNow } from '../../../../factory/engine/types'
import { callsWords, countOf, HELD, JOINED, kindAt, LOOKS, sayWork, timesWords, tookOf, visitsAt } from '../../../../factory/observe'
import type { LogLine, LookTable, ShapeVisit, Trace, TraceRow } from '../../../../factory/observe'
import { sayLength, sayNotKnown, WORDS } from '../../../../factory/traces'
import type { RecordedFacts } from '../../../../factory/traces'
import { clockToSecond, formatClock, formatCount, formatMoney, formatShare, formatSpan, formatTokens, outcomeName, outcomeWords } from '../../../../factory/words'
import { conceptById } from '../../../../model/defaults'
import { outcomeTone } from '../../../../model/factory'
import type { Tone } from '../../../../model/factory'
import type {
  ArchDocument,
  Doer,
  FactoryRun,
  ID,
  MeasureId,
  NodeRef,
  RunItem,
  RunSpan,
  RunTotals,
  Seconds,
  StationId,
  StationTotals,
  TimeSplit,
  WorkKindId,
} from '../../../../model/types'
import type { Reading } from '../reading'
import { failuresSaid, recordedFacts } from '../../traces/told'

/**
 * What the Observe tab says (docs/design/ai-factory-observe.md, 3.5): the facts of a picked row, the lines of a
 * selected shape, the table of two runs' totals and the scenario's expectations, each as the words to print.
 * Nothing is measured here: every figure is the row's, the reader's or the run's totals, and every time, sum
 * and count is worded by src/factory/words. Pure: no React, no DOM, no stores.
 */

/** One line of the tab: a name on the left, what there is to say of it on the right. */
export interface Fact {
  name: string
  value: string
}

/** Two moments this close are one moment: a hop along a connector takes no time. */
const SAME_MOMENT = 1e-6
/** A sum this small is nothing. */
const NOTHING = 1e-9
const NONE = 'none'
/** A time of no length, said by itself. */
const NO_TIME = 'no time'

/* ------------------------------------------------------------------- the words */

function capitalized(text: string): string {
  return text.length > 0 ? text[0].toUpperCase() + text.slice(1) : text
}

/** "A", "A and B", "A, B and C". */
function listed(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** A sum of money as a fact: "$2.04", and "none" for nothing (never "$0.00"). */
export function moneyWords(dollars: number): string {
  if (!Number.isFinite(dollars) || !(dollars > NOTHING)) return NONE
  const said = formatMoney(dollars)
  return said === '$0' ? NONE : said
}

/** A count of tokens beside the word "Tokens", as short as the dock's column has it: "144k", "4.1M", and "none" for nothing. */
export function tokenWords(tokens: number): string {
  if (!Number.isFinite(tokens) || !(tokens >= 0.5)) return NONE
  return formatTokens(tokens, { short: true })
}

/** A length of time by itself: "9 min", and "no time" for none. */
function spanWords(seconds: Seconds): string {
  return seconds > NOTHING ? formatSpan(seconds) : NO_TIME
}

/** A shape's name as it is written on it; what it is when it has no name. */
export function shapeName(graph: FactoryGraph, id: StationId | null | undefined): string {
  const station = id === null || id === undefined ? undefined : graph.stations.get(id)
  if (!station) return 'a shape that is no longer in the drawing'
  return station.label.trim() || conceptById(station.concept)?.name || 'a shape with no name'
}

/** Who did the work of one visit, as it follows "Worked by". */
const DOERS: Record<Doer, string> = { agent: 'an agent', code: 'code', person: 'a person', system: 'a system' }

/**
 * A moment of the run to the second ("Mon 09:00:35"): what takes less than a minute is told apart by its
 * seconds. Said by the words folder; under this name here for whoever imports it from the tab.
 */
export { clockToSecond }

/** A moment of the run without its weekday ("16:49") when it falls on the day of `beside`; with it otherwise. */
export function clockBeside(run: FactoryRun, time: Seconds, beside: Seconds): string {
  const clock = formatClock(run, time)
  return clock.slice(0, 3) === formatClock(run, beside).slice(0, 3) ? clock.slice(4) : clock
}

/* ------------------------------------------------------------------ a picked row */

/** What the third section is called for a picked row: what it shows. A unit of a shape that a visit held is neither a visit nor a call. */
export function rowKind(row: TraceRow): 'Summary' | 'Visit' | 'Call' | 'Calls' | 'In use' {
  if (row.type === 'work') return 'Summary'
  if (row.type === 'fold') return 'Calls'
  if (row.type === 'uses') return 'In use'
  return row.call ? 'Call' : 'Visit'
}

/** An item of a run by its id: its place in the record is its id unless the record says otherwise. */
function itemById(run: FactoryRun, id: number): RunItem | undefined {
  const at = run.items[id]
  return at !== undefined && at.id === id ? at : run.items.find((item) => item.id === id)
}

/**
 * True for a row that had not ended when the record stopped, as `sayRow` tells it (src/factory/observe/say.ts):
 * its last span says no outcome and reaches the end of the record, and what it is a visit of is still in the
 * factory. A visit that only stood in line or was held, and then went on, left no outcome in the record and is
 * over all the same.
 */
function underWay(row: TraceRow, run: FactoryRun): boolean {
  if (row.type === 'fold') return false
  if (row.type === 'work') {
    const root = itemById(run, row.case)
    if (!root) return false
    const place = (id: number): number => (run.items[id]?.id === id ? id : run.items.findIndex((item) => item.id === id))
    return finalItem(run, root, place).ended === null
  }
  const last = row.spans[row.spans.length - 1]
  const span = last === undefined ? undefined : run.spans[last]
  // A visit that left no span: it is where the work stands when the trace says nothing of how it ended, neither
  // an outcome nor that its work was joined with other work there.
  if (span === undefined || span.id !== last) return (row.type === 'visit' || row.type === 'inside') && row.outcome === undefined && row.joined !== true
  const item = itemById(run, span.item)
  return item !== undefined && item.ended === null && span.outcome === undefined && span.end >= recordEnd(run)
}

/** The reasons a row was held for, the longest first. */
function heldFor(row: TraceRow): string {
  const lengths = new Map<NonNullable<RunSpan['reason']>, number>()
  for (const segment of row.segments) {
    if (segment.kind !== 'hold' || segment.reason === undefined) continue
    lengths.set(segment.reason, (lengths.get(segment.reason) ?? 0) + Math.max(0, segment.end - segment.start))
  }
  const reasons = [...lengths].sort((a, b) => b[1] - a[1]).map(([reason]) => HELD[reason])
  return reasons.length > 0 ? ` ${listed(reasons)}` : ''
}

/**
 * How long a row took, with where the time went: the parts that are not nothing, each in its words and then its
 * time, as the specification prints them (11.2: "1.1 days: held for an answer 1.1 days"; "2.8 days: in line 2.8
 * days, working 20 min" would be said "working 20 min, in line 2.8 days"). "So far" for a row the record ends in.
 */
export function tookWords(row: TraceRow, run: FactoryRun): string {
  const fold = row.type === 'fold'
  const whole = fold ? row.waited + row.held + row.worked : Math.max(0, row.end - row.start)
  if (!(whole > NOTHING)) return NO_TIME
  const said = `${formatSpan(whole)}${fold ? ' in all' : underWay(row, run) ? ' so far' : ''}`
  if (row.type === 'uses' || row.type === 'offDrawing') return said
  const parts: string[] = []
  if (row.worked > NOTHING) parts.push(`working ${formatSpan(row.worked)}`)
  if (row.waited > NOTHING) parts.push(`in line ${formatSpan(row.waited)}`)
  if (row.held > NOTHING) parts.push(`held${heldFor(row)} ${formatSpan(row.held)}`)
  return parts.length > 0 ? `${said}: ${parts.join(', ')}` : said
}

/** The item a row is of, among those of its piece of work. */
function itemOf(row: TraceRow, reading: Reading): RunItem | undefined {
  return reading.reader.caseOf(row.case).items.find((item) => item.id === row.item)
}

/** True for the visit at which its work became part of other work (a batch, the other parts of a split): it ended there, and so. */
function joinedHere(row: TraceRow, reading: Reading): boolean {
  if (row.call || (row.type !== 'visit' && row.type !== 'inside')) return false
  const item = itemOf(row, reading)
  return item !== undefined && item.fate === 'merged' && item.ended !== null && Math.abs(item.ended - row.end) <= SAME_MOMENT
}

/** True when the pure half's visit of a row says that its work was joined with other work there. */
function visitJoined(row: TraceRow, reading: Reading): boolean {
  if (row.station === null) return false
  return visitsAt(reading.run, reading.graph, row.station).some((visit) => visit.row === row.id && visit.outcome === 'joined')
}

/** How a row ended, when there is something to say. */
function endedWords(row: TraceRow, reading: Reading): string | null {
  if (row.type === 'fold') {
    const ways = Object.entries(row.outcomes ?? {}).filter(([, count]) => count > 0)
    const parts = ways.sort((a, b) => b[1] - a[1]).map(([name, count]) => `${formatCount(count)} ${outcomeWords(name)}`)
    const ended = ways.reduce((sum, [, count]) => sum + count, 0)
    const open = (row.count ?? ended) - ended
    if (open > 0) parts.push(`${formatCount(open)} still under way`)
    return parts.length > 0 ? parts.join(', ') : null
  }
  if (underWay(row, reading.run)) return 'not yet: the run stopped first'
  // A visit at which its work became part of other work has no outcome of its own: the trace says so itself
  // (`TraceRow.joined`), in the words `sayRow` has for it.
  if (row.joined === true) return JOINED
  const joined = joinedHere(row, reading)
  // A row the trace did not mark so, whose work was joined the moment it arrived: the pure half's visit of the
  // row says that it was joined (`visitsAt`), as the shape's log does.
  if (joined && row.outcome !== undefined && visitJoined(row, reading)) return JOINED
  if (row.outcome !== undefined) return outcomeWords(row.outcome)
  // A visit that is over and left no outcome in the record only stood in line or was held, and then went on.
  if (row.type !== 'visit' && row.type !== 'inside') return null
  return joined ? JOINED : outcomeWords('done')
}

/** How many of the shape's workers were busy as the work of a visit began: from the reader's picture of that moment. */
function busyThen(row: TraceRow, reading: Reading): string {
  const station = row.station === null ? undefined : reading.graph.stations.get(row.station)
  if (!station || !(station.workers > 0) || station.inner !== undefined) return ''
  const began = row.segments.find((segment) => segment.kind === 'work' || segment.kind === 'out')
  if (!began) return ''
  const frame = reading.reader.frameAt({ at: 'time', time: began.start, glide: 0 }, { scope: station.parent ?? '' })
  const working = frame.stations.get(station.nodeId)?.working ?? 0
  // The visit itself is one of them, whatever the picture of an instant says of a visit that begins in it.
  const busy = Math.min(station.workers, Math.max(1, working))
  return `, ${formatCount(busy)} of ${formatCount(station.workers)} busy`
}

/** Money or tokens of a row: its own and, where it has rows under it that had some, with them. */
function ownAndAll(own: string, all: string, more: boolean): string {
  if (!more) return own
  return `${own === NONE ? 'none of its own' : own}, ${all} with the rows under it`
}

/** True for a row of a call that came on by a hand-off: the same call, at the next shape it stood at (an ask in an inbox, then with a person). */
function handedOn(row: TraceRow, graph: FactoryGraph): boolean {
  const link = row.cameBy === null ? undefined : graph.links.get(row.cameBy)
  return link !== undefined && link.role !== 'call'
}

/**
 * The calls under a row, by what they carry, in the Summary's words and order: "4 model calls, 9 context reads".
 * A call is one call however many shapes it stood at (7.1), as the Summary counts it: it is counted where it
 * was made, not again where a waiting place handed it on, and where it was answered when a gateway passed it
 * on as a call of the same kind.
 */
function callsUnder(row: TraceRow, trace: Trace, reading: Reading): string | null {
  const { graph } = reading
  const counts = new Map<WorkKindId, number>()
  const walk = (parent: TraceRow): void => {
    const rows: TraceRow[] = []
    for (const id of parent.children) {
      const child = trace.rows.get(id)
      if (child) rows.push(child)
    }
    for (const child of rows) {
      if (child.call && child.type !== 'uses' && !handedOn(child, graph)) {
        // Passed on as a call of the same kind, from any shape this call stood at: the one that answered it is the call to count.
        const passedOn = rows.some(
          (same) =>
            same.call &&
            same.item === child.item &&
            same.children.some((under) => {
              const next = trace.rows.get(under)
              return next !== undefined && next.call && next.kind === child.kind && !handedOn(next, graph)
            }),
        )
        if (!passedOn) counts.set(child.kind, (counts.get(child.kind) ?? 0) + (child.count ?? 1))
      }
      walk(child)
    }
  }
  walk(row)
  return counts.size === 0 ? null : callsWords(reading.doc, counts)
}

/** The connector a row came by, by the name of the shape it starts at. */
function cameByWords(row: TraceRow, graph: FactoryGraph): string | null {
  if (row.cameBy === null || row.type === 'uses' || row.type === 'work') return null
  const link = graph.links.get(row.cameBy)
  if (!link) return null
  return `${link.role === 'call' ? 'a call' : 'the connector'} from ${shapeName(graph, link.from)}`
}

/** Where a visit on the main line went on, or why it went nowhere. */
function wentOnWords(row: TraceRow, trace: Trace, reading: Reading): string | null {
  if ((row.type !== 'visit' && row.type !== 'inside') || row.call || row.station === null) return null
  const { graph } = reading
  if (underWay(row, reading.run)) return 'nowhere yet: the run stopped while it was here'
  const ends: string[] = []
  /** The outcomes the connectors it went on by are taken on: '' for one that asks for none. */
  const taken = new Set<string>()
  for (const next of trace.rows.values()) {
    if (next === row || next.cameBy === null || next.parent !== row.parent || next.call) continue
    if (next.type !== 'visit' && next.type !== 'inside') continue
    if (Math.abs(next.start - row.end) > SAME_MOMENT) continue
    const link = graph.links.get(next.cameBy)
    if (!link || link.from !== row.station) continue
    const name = shapeName(graph, link.to)
    if (!ends.includes(name)) ends.push(name)
    taken.add(link.on)
  }
  if (ends.length > 0) {
    // Where it went, and the outcome its connector is taken on when it asks for one (11.2: "to File and notify, on
    // approved"). After "on" the outcome stands as a name ("on changed"), not as what it is called by itself.
    const on = taken.size === 1 ? [...taken][0] : ''
    return `to ${listed(ends)}${on !== '' ? `, on ${outcomeName(on)}` : ''}`
  }

  const station = graph.stations.get(row.station)
  const name = shapeName(graph, row.station)
  const outcome = row.outcome ?? 'done'
  const bad = outcomeTone(outcome) === 'bad'
  // Out of the diagram it was inside: the shape it is inside ended in the same moment, and as this visit did.
  const door = row.parent !== null ? trace.rows.get(row.parent) : undefined
  if (door && door.type === 'inside' && Math.abs(door.end - row.end) <= SAME_MOMENT) {
    const out = `out of ${shapeName(graph, door.station)}${bad ? `, ${outcomeWords(outcome)}` : ''}`
    // Where the work went from there is that shape's row to say, unless it went nowhere: then this is where it stopped.
    const after = wentOnWords(door, trace, reading)
    return after !== null && /(^|, then )nowhere:/.test(after) ? `${out}, then ${after}` : out
  }
  const ways = station ? station.flows.map((id) => graph.links.get(id)).filter((link) => link !== undefined) : []
  if (bad && !ways.some((link) => link.on === outcome)) return `nowhere: nothing leaves ${name} for ${outcomeWords(outcome)}`
  const item = itemOf(row, reading)
  const endedHere = item !== undefined && item.ended !== null && Math.abs(item.ended - row.end) <= SAME_MOMENT
  if (endedHere && item.fate === 'merged') return 'on as part of other work: it was joined with it here'
  if (!ways.some((link) => link.on === outcome || (!bad && link.on === ''))) {
    if (ways.length > 0) return `nowhere: nothing leaves ${name} for ${outcomeWords(outcome)}`
    return endedHere && item.fate === 'done' ? 'nowhere: the work ended here' : `nowhere: no connector carries work on from ${name}`
  }
  if (endedHere && item.fate === 'dropped') return 'nowhere: the work was dropped here'
  return null
}

/** The told step that made a row happen: its number and its caption. */
function stepWords(row: TraceRow, run: FactoryRun): string | null {
  if (row.step === undefined) return null
  const at = run.scenario.steps.findIndex((step) => step.id === row.step)
  if (at < 0) return null
  const say = run.scenario.steps[at].say.trim()
  return say ? `${at + 1}: ${say}` : `${at + 1}`
}

/**
 * The facts of a picked row (3.5 b), each only when there is something to say: Took (with where the time went),
 * Ended, Worked by, Cost and Tokens (its own and, where it has rows under it, with them), Calls (how many of
 * each kind), Came by (the connector by the name of the shape it starts at) and Went on (where to, and on which
 * outcome: "to File and notify, on approved", "to Coding agent, on changed"; or why it went nowhere), Lap,
 * Step and Recorded.
 */
export function rowFacts(row: TraceRow, trace: Trace, reading: Reading): Fact[] {
  const facts: Fact[] = [{ name: 'Took', value: tookWords(row, reading.run) }]
  const add = (name: string, value: string | null): void => {
    if (value !== null && value !== '') facts.push({ name, value })
  }
  add('Ended', endedWords(row, reading))
  // A recorded run: what the trace itself said of a failure at this visit.
  for (const mark of failuresSaid(reading.run, row.case)) if (mark.at === row.station && mark.item === row.item && mark.time >= row.start - SAME_MOMENT && mark.time <= row.end + SAME_MOMENT) add('The trace says', mark.say)
  if (row.by !== undefined && row.type !== 'work' && row.type !== 'fold') add('Worked by', `${DOERS[row.by]}${busyThen(row, reading)}`)
  // A recorded run whose trace carries no cost (no tokens) says so (docs/traces.md). And a span of a trace that
  // says no sum of its own is not known to have spent nothing: "none" is said of a simulated run alone.
  const recorded = recordedFacts(reading.run)
  const unknown = recorded?.unknown ?? []
  const under = row.type !== 'work' && row.children.length > 0
  const sum = (own: string, all: string, more: boolean): string | null => {
    if (row.type === 'work') return recorded && all === NONE ? null : all
    if (!recorded) return ownAndAll(own, all, more)
    if (own === NONE) return more ? `${all} with the rows under it` : null
    return ownAndAll(own, all, more)
  }
  add('Cost', unknown.includes('cost') ? WORDS.costNotKnown : sum(moneyWords(row.cost), moneyWords(row.costAll), under && row.costAll - row.cost > NOTHING))
  add('Tokens', unknown.includes('tokens') ? WORDS.tokensNotKnown : sum(tokenWords(row.tokens), tokenWords(row.tokensAll), under && row.tokensAll - row.tokens >= 0.5))
  add('Calls', callsUnder(row, trace, reading))
  add('Came by', cameByWords(row, reading.graph))
  add('Went on', wentOnWords(row, trace, reading))
  if (row.lap > 1 && row.type !== 'work') add('Lap', `${row.lap}: this work came back here`)
  add('Step', stepWords(row, reading.run))
  if (row.recorded) add('Recorded', "in the factory's own traces")
  return facts
}

export interface RowHeading {
  /** The row's title: the shape's label. */
  title: string
  /** Its standard trace name; for a row of a recorded run, the span's own name as the trace wrote it. */
  name: string
  /** True where `name` is the trace's own: a name of a trace is shown as text in its own direction. Absent otherwise. */
  own?: true
  /** The piece of work, and which visit of it this is: "Pull request 27, lap 1". */
  work: string
  /** When it began, in the run's clock and from when its piece of work entered: "Mon 14:39, 34 min in". */
  began: string
}

/** How far into something a moment is, as the playback bar counts it: whole minutes within the first hour. */
function inWords(since: Seconds): string {
  if (since < 0.5) return 'at the start'
  const told = since >= 60 && since < 3600 ? Math.floor(since / 60) * 60 : since
  return `${formatSpan(told)} in`
}

/**
 * The lines over a picked row's facts. `said`: for a recorded run, each work span's own name by the span's id in
 * the record (the reader's report): the row then says the trace's own name in place of the one the app makes up
 * from the shape.
 */
export function rowHeading(row: TraceRow, trace: Trace, reading: Reading, said?: Readonly<Record<number, string>>): RowHeading {
  const root = trace.rows.get(trace.root)
  const entered = root ? root.start : row.start
  const parts = [reading.say.workName(row.case)]
  if (row.type === 'fold') parts.push(`${formatCount(row.count ?? 0)} calls`)
  else if (row.type !== 'work') parts.push(`lap ${row.lap}`)
  if (row.part) parts.push(`part ${row.part[0]} of ${row.part[1]}`)
  let own = ''
  if (said !== undefined) {
    for (const id of row.spans) {
      const name = Object.prototype.hasOwnProperty.call(said, id) ? said[id] : undefined
      if (typeof name === 'string' && name.trim() !== '') {
        own = name.trim()
        break
      }
    }
  }
  return {
    title: row.title.trim() || shapeName(reading.graph, row.station),
    name: own !== '' ? own : row.name.trim(),
    ...(own !== '' ? { own: true as const } : {}),
    work: parts.join(', '),
    began: `${formatClock(reading.run, row.start)}, ${inWords(Math.max(0, row.start - entered))}`,
  }
}

/**
 * A sentence that begins with the name of a piece of work, with that name apart ("Acme, March close" and ": done
 * at File and notify after 2.1 days."). Of a recorded run the name is the trace's own: the tab shows it as text
 * in its own direction, on one line, and the sentence goes on after it. `name`: the piece of work's name as the
 * list has it; a sentence begins it with a capital, and goes on with ": " or, after a name that ends with a mark
 * of its own, with a space (`sayRun`). Null where the sentence does not begin so: it is then said whole.
 */
export function nameFirst(sentence: string, name: string | undefined): { name: string; rest: string } | null {
  const told = (name ?? '').trim()
  if (told === '') return null
  const said = told[0].toUpperCase() + told.slice(1)
  if (!sentence.startsWith(said)) return null
  const rest = sentence.slice(said.length)
  return rest.startsWith(': ') || rest.startsWith(' ') ? { name: said, rest } : null
}

export interface BarPart {
  kind: TraceRow['segments'][number]['kind']
  /** Where it begins and how wide it is, as shares of the row's length. */
  from: number
  width: number
}

/** A row's bar, alone: its segments as shares of its length. Empty for a row of no length. */
export function barParts(row: TraceRow): BarPart[] {
  const whole = row.end - row.start
  if (!(whole > NOTHING)) return []
  const parts: BarPart[] = []
  for (const segment of row.segments) {
    const from = Math.min(1, Math.max(0, (segment.start - row.start) / whole))
    const to = Math.min(1, Math.max(0, (segment.end - row.start) / whole))
    if (to > from) parts.push({ kind: segment.kind, from, width: to - from })
  }
  return parts
}

/* --------------------------------------------------------------------- the run */

/** A measure's value, said by its unit. */
export function measureWords(info: MeasureInfo, value: number): string {
  switch (info.unit) {
    case 'time':
      return formatSpan(value)
    case 'money':
      return value > NOTHING ? formatMoney(value) : '–'
    case 'tokens':
      return value >= 0.5 ? formatTokens(value, { short: true }) : '–'
    case 'share':
      return formatShare(value)
    default:
      return formatCount(value)
  }
}

export interface CompareLine {
  measure: MeasureId
  name: string
  /** This run, and the one it is compared with. */
  here: string
  there: string
  /** True when this run is the better of the two, false when the other is, null when it cannot be said. */
  better: boolean | null
}

/** Two runs' totals, one line for each measure that both have. */
export function compareLines(here: RunTotals, there: RunTotals): CompareLine[] {
  const lines: CompareLine[] = []
  for (const row of compareTotals(here, there)) {
    if (row.a === null || row.b === null) continue
    const info = MEASURES[row.measure]
    lines.push({ measure: row.measure, name: info.name, here: measureWords(info, row.a), there: measureWords(info, row.b), better: row.better })
  }
  return lines
}

/**
 * The measures a trace says nothing of: it says when a span began and ended, not what work waited for, who of
 * the people was needed, or what the engine alone counts (work that was dropped, flawed work that got through).
 */
const NOT_OF_A_TRACE: ReadonlySet<string> = new Set(['waiting', 'line', 'busy', 'longestWait', 'peopleTime', 'touches', 'dropped', 'escaped'])

/**
 * The totals of a recorded run beside the scenario's, as its column may say them (docs/traces.md): where cost or
 * tokens are not in the trace the cell says so and never "$0"; where a trace cannot say a thing (waiting,
 * people's time) the cell is a dash. With the record's own totals handed in (`there`), a time it really took and
 * its tokens are said as the block of the recorded run says them ("42.5 s" and "7,040", where the engine's
 * rounding would say "43 s" and "7k"): one run is said one way in one tab. The scenario's own column is untouched.
 */
export function recordedLines(lines: readonly CompareLine[], facts: Pick<RecordedFacts, 'unknown'>, there?: RunTotals): CompareLine[] {
  return lines.map((line) => {
    const money = line.measure === 'cost' || line.measure === 'costPerDone'
    if (money && facts.unknown.includes('cost')) return { ...line, there: WORDS.costNotKnown, better: null }
    if (line.measure === 'tokens' && facts.unknown.includes('tokens')) return { ...line, there: WORDS.tokensNotKnown, better: null }
    if (NOT_OF_A_TRACE.has(line.measure)) return { ...line, there: '–', better: null }
    const value = there === undefined ? null : totalMeasure(there, line.measure)
    if (value === null) return line
    const unit = MEASURES[line.measure].unit
    if (unit === 'time') return { ...line, there: sayLength(value) }
    if (unit === 'tokens' && value >= 0.5) return { ...line, there: formatCount(Math.round(value)) }
    return line
  })
}

/** The name of the shape an expectation is about. */
function refName(graph: FactoryGraph, at: NodeRef): string {
  if (at.diagram === undefined) return shapeName(graph, at.node)
  const ending = `/${at.node}`
  for (const id of graph.stations.keys()) if (id.endsWith(ending)) return shapeName(graph, id)
  return shapeName(graph, null)
}

export interface Expectations {
  met: number
  of: number
  /** Those that are not met, in words: what was expected, and what the run came to. */
  unmet: string[]
}

/** Of a run that ended too big no expectation is judged: the one sentence that says so and why (src/api/runCut). */
export interface NotJudged {
  notChecked: string
}

/**
 * The scenario's expectations against the run: how many are met, and the others in words. Null when it has
 * none. Of a run that ended too big none is judged and none is counted: the sentence of that stands in their
 * place. An expectation that is not met is a finding about the run (10.5, `notMet`), and a finding is said by
 * the shared module alone: `shared` is what `findingsOf` of src/factory/findings says of the whole run, and where
 * it has the sentence of an expectation that sentence is the line ("Expected: a computer is not held while
 * people decide. Cost at Cloud computers was $31.82, over $1."). The module says nothing of an expectation the
 * run could not answer: that one is said here.
 */
export function expectations(run: FactoryRun, graph: FactoryGraph, shared: ReadonlyArray<{ id: string; code: string; say: string }> = []): Expectations | NotJudged | null {
  const checks = run.checks ?? []
  if (checks.length === 0) return null
  const unjudged = whyUnchecked({ stopped: run.stopped, outgrew: run.outgrew, checks })
  if (unjudged !== null) return { notChecked: notChecked(unjudged) }
  const unmet: string[] = []
  let met = 0
  checks.forEach(({ check, value, passed }, index) => {
    if (passed === true) {
      met++
      return
    }
    const found = shared.find((finding) => finding.code === 'notMet' && finding.id === `notMet:${index}`)
    if (found) {
      unmet.push(found.say)
      return
    }
    const info = MEASURES[check.measure]
    const what = `${info.name}${check.at ? ` at ${refName(graph, check.at)}` : ''}`
    const limit = measureWords(info, check.value)
    const measured =
      value === null
        ? `${what} could not be measured in this run.`
        : `${what} was ${measureWords(info, value)}, ${check.is === 'under' ? (value > check.value ? 'over' : 'not under') : value < check.value ? 'under' : 'not over'} ${limit}.`
    const say = check.say?.trim().replace(/[.!?]+$/, '')
    unmet.push(`Not met: ${say ? `${capitalized(say)}. ${measured}` : measured}`)
  })
  return { met, of: checks.length, unmet }
}

/* ----------------------------------------------------------------- the Summary */

/**
 * The parts of a `TimeSplit` in the order they are said, each in its words (docs/design/ai-factory-spec.md,
 * 11.4): `closed` is "people away", the time work waited for a shape outside its hours.
 */
export const TIME_PARTS: ReadonlyArray<readonly [keyof TimeSplit, string]> = [
  ['working', 'working'],
  ['withPeople', 'with people'],
  ['forPeople', 'waiting for people'],
  ['closed', 'people away'],
  ['inLine', 'in line'],
  ['forMachines', 'waiting for a machine'],
  ['held', 'held on purpose'],
]

/** One part of a time split as a number that can be added up: nothing for what is not a time. */
function partOf(time: TimeSplit, part: keyof TimeSplit): Seconds {
  const seconds = time[part]
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0
}

/** The parts of a time split, added up: the lead time they are the parts of. */
export function timeWhole(time: TimeSplit): Seconds {
  return TIME_PARTS.reduce((sum, [part]) => sum + partOf(time, part), 0)
}

/**
 * Where the time went: the parts that are not nothing, in the order of `TIME_PARTS` ("working 53 min, with
 * people 39 min, waiting for people 9.9 h, people away 21 h, in line 5 min"). Empty when every part is nothing.
 */
export function timeWords(time: TimeSplit): string {
  const said: string[] = []
  for (const [part, words] of TIME_PARTS) {
    const seconds = partOf(time, part)
    if (seconds > NOTHING) said.push(`${words} ${formatSpan(seconds)}`)
  }
  return said.join(', ')
}

/**
 * How many people the work of a run went to: the shapes a person works at where work was done, each for as
 * many as work there at once (one where the shape has no limit).
 */
export function peopleIn(graph: FactoryGraph, reader: RunReader): number {
  let people = 0
  for (const station of graph.stations.values()) {
    if (station.by !== 'person' || station.role === 'none') continue
    const totals = reader.station(station.id)
    if (totals.finished > 0 || totals.worked > NOTHING) people += Math.max(1, Math.round(station.workers))
  }
  return people
}

/**
 * How many people one piece of work went to: the different shapes of its trace that a person worked at, for
 * however short a time. A visit is a person's as the engine counts a touch (`CaseSummary.touches`): a span of
 * work is in it, so a person who only sends the work (it enters at them, in no time) is one of them, and a
 * person the work still stands in line for is not. Nor is a shape with a diagram inside: its work is done inside.
 */
export function peopleOf(trace: Trace, run: FactoryRun): number {
  const shapes = new Set<StationId>()
  for (const row of trace.rows.values()) {
    if (row.by !== 'person' || row.station === null || row.type === 'inside' || shapes.has(row.station)) continue
    if (row.worked > NOTHING || row.spans.some((id) => run.spans[id]?.id === id && run.spans[id].kind === 'work')) shapes.add(row.station)
  }
  return shapes.size
}

/**
 * What the line "People" says of a run worked out in light detail (5.3) in which nobody is counted: such a record
 * has no call of its own, so a person who was asked by a call is not in it, and "nobody touched this work" may
 * not be so.
 */
export const PEOPLE_NOT_COUNTED = 'not counted in this run'

/** And what it adds to the people such a record does count, those who work on the line itself. */
const ASKED_NOT_COUNTED = 'people asked by a call are not counted'

/** The line "People" of a Summary: who touched the work, as far as the record can know. `light`: it was worked out without each call. */
function peopleLine(touches: number, time: Seconds, people: number | undefined, light: boolean): string {
  if (!light) return peopleWords(touches, time, people)
  return touches >= 0.5 ? `${peopleWords(touches, time, people)}; ${ASKED_NOT_COUNTED}` : PEOPLE_NOT_COUNTED
}

/**
 * Who touched the work: "nobody touched this work", or how many people, how many times and for how long
 * ("1 person, 44 times, 26 h"). `people`: how many different people; they are never more than the times, and
 * "people" alone where it is not known how many they were (one time is one person, known or not).
 */
export function peopleWords(touches: number, time: Seconds, people?: number): string {
  if (!(touches >= 0.5)) return 'nobody touched this work'
  const times = Math.round(touches)
  const count = people === undefined || !(people >= 0.5) ? (times === 1 ? 1 : null) : Math.max(1, Math.min(Math.round(people), times))
  const said = [count === null ? 'people' : countOf(count, 'person', 'people'), timesWords(times)]
  if (time > NOTHING) said.push(formatSpan(time))
  return said.join(', ')
}

/** Money and tokens in one line: the sums that are not nothing, and "none" when nothing was spent. */
function spentWords(parts: ReadonlyArray<string | null>): string {
  const said = parts.filter((part): part is string => part !== null)
  return said.length > 0 ? said.join(', ') : NONE
}

/**
 * The line "Money" of a recorded run whose trace does not carry a cost or tokens (docs/traces.md): what the trace
 * does say, then the reader's words for what it does not ("7,040 tokens, cost not in the trace"; "cost and tokens
 * not in the trace"). Never "none" and never "$0": the record's sum of what is not known is 0, and nobody may say
 * it. Tokens are the whole count, as the block of the recorded run says them. Null where both are in the trace.
 */
function spentOfRecorded(run: FactoryRun, money: ReadonlyArray<string | null>, tokens: number): string | null {
  const facts = recordedFacts(run)
  const notKnown = facts ? sayNotKnown(facts) : ''
  if (!facts || notKnown === '') return null
  const said: string[] = []
  if (!facts.unknown.includes('cost')) for (const part of money) if (part !== null) said.push(part)
  if (!facts.unknown.includes('tokens') && Number.isFinite(tokens) && tokens >= 0.5) said.push(`${formatCount(Math.round(tokens))} tokens`)
  return [...said, notKnown].join(', ')
}

/** Tokens as they follow a sum of money: "1.8M tokens"; null for none. */
function tokensAfter(tokens: number): string | null {
  return Number.isFinite(tokens) && tokens >= 0.5 ? `${formatTokens(tokens, { short: true })} tokens` : null
}

/** A sum of money that is not nothing, with what it is the sum of; null for none. */
function moneyAfter(dollars: number | null, of: string): string | null {
  if (dollars === null) return null
  const said = moneyWords(dollars)
  return said === NONE ? null : `${said}${of}`
}

export interface SummaryLines {
  /** What it sums up: all work, or one piece of work. */
  of: 'all' | 'one'
  /** For one piece of work: its story in a sentence, which the Summary begins with. Null for all work. */
  say: string | null
  facts: Fact[]
  /** What else there is to say, each a sentence of its own: "Flawed, and it ended as done." */
  notes: string[]
}

/**
 * The Summary of all work (11.4), from the run's totals: the lead time, typical and slow; where the time of a
 * piece of work went, on average over those that were done, with the average its parts add up to; money (in
 * all, for each one done, tokens); who touched the work; and what escaped, when any did. `people`: how many
 * different people it went to (`peopleIn`). `light`: the run was worked out without each call, so a person a
 * call asked is not counted in it, and the line says so.
 */
export function runSummary(totals: RunTotals, people?: number, light = false, run?: FactoryRun): SummaryLines {
  const facts: Fact[] = []
  facts.push({
    name: 'Lead time',
    value: totals.leadTime ? `${spanWords(totals.leadTime.typical)} typical, ${spanWords(totals.leadTime.slow)} slow` : 'none: nothing was done in this run',
  })
  // The totals' split is the average over the work that was done: its parts add up to that average, which is said with them.
  const went = timeWords(totals.time)
  if (went !== '') facts.push({ name: 'Time went to', value: `${went}: ${formatSpan(timeWhole(totals.time))} on average for each one done` })
  const money = [moneyAfter(totals.cost, ' in all'), moneyAfter(totals.costPerDone, ' for each one done')]
  facts.push({
    name: 'Money',
    // `run`: a recorded run says what its trace does not carry, where a simulated run that spent nothing says "none".
    value: (run && spentOfRecorded(run, money, totals.tokens)) ?? spentWords([...money, tokensAfter(totals.tokens)]),
  })
  facts.push({ name: 'People', value: peopleLine(totals.touches, totals.peopleTime, people, light) })
  if (totals.escaped >= 0.5) {
    const escaped = Math.round(totals.escaped)
    facts.push({ name: 'Escaped', value: `${countOf(escaped, 'flawed piece of work', 'flawed pieces of work')} ended as done` })
  }
  return { of: 'all', say: null, facts, notes: [] }
}

/** A shape a piece of work came back to, and how many times. */
export interface LapsAt {
  name: string
  times: number
}

/**
 * The shapes a piece of work came back to, each with how many times, those it came back to most first: a visit
 * on its third lap came back twice. Read from the rows of its trace, which carry their lap; a call has none.
 */
export function lapsOf(trace: Trace, graph: FactoryGraph): LapsAt[] {
  const laps = new Map<StationId, number>()
  for (const row of trace.rows.values()) {
    if (row.call || row.station === null || (row.type !== 'visit' && row.type !== 'inside') || !(row.lap > 1)) continue
    laps.set(row.station, Math.max(laps.get(row.station) ?? 0, row.lap))
  }
  return [...laps].map(([station, lap]) => ({ name: shapeName(graph, station), times: lap - 1 })).sort((a, b) => b.times - a.times)
}

/**
 * How often a piece of work came back, and to which shapes: "came back 4 times: twice to Explain exceptions,
 * twice to Reviewer approves", "came back once to CI pipeline". The count is the engine's (`CaseSummary.laps`);
 * the shapes are said where their own laps add up to it, and the count alone where they do not.
 */
export function lapsWords(laps: number, at: readonly LapsAt[] = []): string {
  const times = Math.round(laps)
  const adds = at.length > 0 && at.reduce((sum, one) => sum + one.times, 0) === times
  const where = !adds ? '' : at.length === 1 ? ` to ${at[0].name}` : `: ${at.map((one) => `${timesWords(one.times)} to ${one.name}`).join(', ')}`
  return `came back ${timesWords(times)}${where}`
}

/** What else the Summary of one piece of work says when its trace is at hand. */
export interface WorkSummaryMore {
  /** How many different people it went to (`peopleOf` its trace). */
  people?: number
  /** The calls it made, by what they carried, when it made any. */
  calls?: string | null
  /** Who worked on it, each with their time: "people 1.5 h, agents 7.2 min, code 14 s". */
  workedBy?: string | null
  /** Its money by who was paid: "agents $1.20, models $0.39, machines $0.07". */
  paidTo?: string | null
  /** The shapes it came back to (`lapsOf` its trace). */
  laps?: readonly LapsAt[]
  /** The run was worked out in light detail: a person a call asked is not counted in it, and the line "People" says so. */
  light?: boolean
  /** The run it is of: a recorded run says what its trace does not carry in the line "Money". */
  run?: FactoryRun
}

/**
 * The Summary of one piece of work (11.4), from its `CaseSummary`: first its story (`say`, the sentence
 * `sayWork` gives it), then the same lines of its own. `end`: where the record ends, for a piece of work that
 * is still in the factory. With its trace at hand (`more`) it also says what the first wave's Summary said of
 * one piece of work and 11.4's lines do not (nothing that works is taken out): who worked on it,
 * who was paid, the calls it made, and the shapes it came back to.
 */
export function workSummary(c: CaseSummary, say: string, end: Seconds, more: WorkSummaryMore = {}): SummaryLines {
  const facts: Fact[] = []
  const said = (value: string | null | undefined): value is string => value !== undefined && value !== null && value !== ''
  const open = c.ended === null
  const took = Math.max(0, (c.ended ?? end) - c.born)
  facts.push({ name: 'Lead time', value: `${spanWords(took)}${open ? ' so far' : ''}` })
  const went = timeWords(c.time)
  if (went !== '') facts.push({ name: 'Time went to', value: went })
  if (said(more.workedBy)) facts.push({ name: 'Worked by', value: more.workedBy })
  const money = (more.run && spentOfRecorded(more.run, [moneyAfter(c.cost, '')], c.tokens)) ?? spentWords([moneyAfter(c.cost, ''), tokensAfter(c.tokens)])
  facts.push({ name: 'Money', value: money })
  // Who was paid is said of money that was spent: "none" needs no split.
  if (said(more.paidTo) && moneyWords(c.cost) !== NONE) facts.push({ name: 'Paid to', value: more.paidTo })
  if (said(more.calls)) facts.push({ name: 'Calls', value: more.calls })
  facts.push({ name: 'People', value: peopleLine(c.touches, c.time.withPeople, more.people, more.light === true) })
  if (c.laps >= 0.5) facts.push({ name: 'Laps', value: lapsWords(c.laps, more.laps) })
  const notes = c.flawed && c.fate === 'done' ? ['Flawed, and it ended as done.'] : []
  return { of: 'one', say: say.trim() === '' ? null : say, facts, notes }
}

/**
 * Two lines of the look Everything's table for one piece of work, which the barrel still works out (`LOOKS.all`):
 * who worked on it, each with their time, and its money by who was paid. Null where the table has no such line.
 */
export function lookLines(table: LookTable | null): { workedBy: string | null; paidTo: string | null } {
  const value = (name: string): string | null => table?.facts.find((fact) => fact.name === name)?.value ?? null
  return { workedBy: value('Worked by'), paidTo: value('Money') }
}

/** The calls a piece of work made, by what they carried, as the facts of a row count them; null when it made none. */
export function callsOfWork(trace: Trace, reading: Reading): string | null {
  const root = trace.rows.get(trace.root)
  return root ? callsUnder(root, trace, reading) : null
}

/**
 * The Summary of a reading: of the piece of work in hand (`caseId`, with its trace when there is one), else of
 * all work. Null when no work entered the run: there is nothing to sum up.
 */
export function summaryOf(reading: Reading, caseId: number | null, trace: Trace | null = null): SummaryLines | null {
  const { run, graph, reader } = reading
  const one = caseId === null ? undefined : reader.cases().find((c) => c.case === caseId)
  const light = run.detail === 'light'
  if (one) {
    let more: WorkSummaryMore = { light, run }
    if (trace) {
      // The look Everything is asked of this piece of work, whatever is in hand: its table is kept for the record.
      const look = lookLines(LOOKS.all.table({ doc: reading.doc, run, graph, reader, work: reading.work, trace, until: recordEnd(run) }))
      more = { light, run, people: peopleOf(trace, run), calls: callsOfWork(trace, reading), ...look, laps: lapsOf(trace, graph) }
    }
    return workSummary(one, sayWork(one, reading.say), recordEnd(run), more)
  }
  const totals = reader.totals()
  return totals.started > 0 ? runSummary(totals, peopleIn(graph, reader), light, run) : null
}

/* --------------------------------------------------------------------- a shape */

/** A shape of the diagram on the stage as a run names it: the stage's scope and its node id. */
export function stationOnStage(scope: StationId, nodeId: ID): StationId {
  return scope === '' ? nodeId : `${scope}/${nodeId}`
}

/** The node id of a shape of the run when it is in the diagram on the stage; null when it is in another. */
export function nodeOnStage(station: StationId, scope: StationId): ID | null {
  const cut = station.lastIndexOf('/')
  const diagram = cut < 0 ? '' : station.slice(0, cut)
  return diagram === scope ? station.slice(cut + 1) : null
}

export interface OutcomePart {
  /** The outcome's name; 'open' for visits that had not ended. */
  outcome: string
  /** As it is said: "passed", "open". */
  words: string
  count: number
  /** Its share of all the visits, 0 to 1. */
  share: number
  /** 'open' is drawn hatched: those visits have no outcome yet. */
  tone: Tone | 'open'
}

const TONE_ORDER: Record<Tone, number> = { good: 0, warn: 1, plain: 2, bad: 3 }

/**
 * How the visits to a shape ended, for the split bar and its words: counted by each visit's outcome, the good
 * ones first, those still under way last.
 */
export function outcomeParts(visits: readonly ShapeVisit[]): OutcomePart[] {
  if (visits.length === 0) return []
  const counts = new Map<string, number>()
  let open = 0
  for (const visit of visits) {
    if (visit.end === null || visit.outcome === 'open') open++
    else counts.set(visit.outcome, (counts.get(visit.outcome) ?? 0) + 1)
  }
  const whole = visits.length
  const parts: OutcomePart[] = [...counts]
    .map(([outcome, count]) => ({ outcome, count, tone: outcomeTone(outcome) }))
    .sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone] || b.count - a.count)
    .map(({ outcome, count, tone }) => ({ outcome, words: outcomeWords(outcome), count, share: count / whole, tone }))
  if (open > 0) parts.push({ outcome: 'open', words: 'open', count: open, share: open / whole, tone: 'open' })
  return parts
}

/** What the visits to a shape carried, when they were calls: "1 context read, 1 memory write". Null when none was a call. */
export function visitKinds(visits: readonly ShapeVisit[], run: FactoryRun, doc: ArchDocument): string | null {
  const counts = new Map<WorkKindId, number>()
  let calls = 0
  for (const visit of visits) {
    if (!visit.call) continue
    const item = itemById(run, visit.item)
    if (!item) continue
    calls++
    const kind = kindAt(item, visit.start)
    counts.set(kind, (counts.get(kind) ?? 0) + 1)
  }
  return calls === 0 ? null : callsWords(doc, counts)
}

/** "39: 30 passed, 7 failed, 2 open"; for a shape that only answered calls that all ended well, what they carried. */
export function visitsWords(visits: number, parts: readonly OutcomePart[], kinds: string | null, allCalls: boolean): string {
  const count = formatCount(visits)
  const plain = parts.every((part) => part.tone === 'good' || part.tone === 'open')
  if (kinds !== null && allCalls && plain) return `${count}: ${kinds}`
  if (parts.length === 0) return count
  return `${count}: ${parts.map((part) => `${formatCount(part.count)} ${part.words}`).join(', ')}`
}

/**
 * The lines of "In this run" under the visits (3.5 c): the time a visit took, the line, how busy, cost and tokens.
 *
 * `run`: the run the totals are of, which the tab's "In this run" of a selected shape hands in (the run it
 * reads). It matters for a recorded run alone (docs/traces.md): what a trace does not say is never said as none.
 * Where the trace carries no cost (no tokens) the line says so in place of "none"; a shape whose spans say no
 * sum is not known to have spent nothing, so that line is left out; and a trace says when a span began and
 * ended, not what work waited for, so "nothing waited here" is not said of it either. With none handed in the
 * totals are said as those of a run the engine worked out.
 */
export function shapeFacts(
  totals: StationTotals,
  took: { typical: Seconds; slow: Seconds } | null,
  workers: number,
  run: FactoryRun | null = null,
): Fact[] {
  const facts: Fact[] = []
  const recorded = recordedFacts(run)
  // Visits of no length (work that only enters, or is handed straight on) took no time: said so, never "0".
  if (took) facts.push({ name: 'Took', value: took.slow > NOTHING ? `${spanWords(took.typical)} typical, ${formatSpan(took.slow)} slow` : NO_TIME })
  const waited = totals.waited > NOTHING || totals.longestLine > 0
  if (!recorded || waited) {
    facts.push({
      name: 'In line',
      value:
        totals.waited > NOTHING
          ? `${formatSpan(totals.waited)} in all, ${spanWords(totals.longestWait)} at the longest, up to ${formatCount(totals.longestLine)} waiting`
          : totals.longestLine > 0
            ? `up to ${formatCount(totals.longestLine)} waiting, for no time`
            : 'nothing waited here',
    })
  }
  if (totals.busy !== null && workers > 0) facts.push({ name: 'Busy', value: `${formatShare(totals.busy)} of its ${formatCount(workers)}` })
  const unknown = recorded?.unknown ?? []
  const cost = unknown.includes('cost') ? WORDS.costNotKnown : moneyWords(totals.cost)
  const tokens = unknown.includes('tokens') ? WORDS.tokensNotKnown : tokenWords(totals.tokens)
  if (!recorded || cost !== NONE) facts.push({ name: 'Cost', value: cost })
  if (!recorded || tokens !== NONE) facts.push({ name: 'Tokens', value: tokens })
  // Flawed work that was found out here (11.4): said only when there was any.
  if (totals.caught >= 0.5) facts.push({ name: 'Caught', value: countOf(Math.round(totals.caught), 'flawed piece of work', 'flawed pieces of work') })
  return facts
}

function someOrNone(count: number): string {
  return count > 0 ? formatCount(count) : NONE
}

/**
 * A shape at the playhead (3.5 c, "Now"): "2 working, none in line. Last: passed, 16:49". Of a recorded run no
 * line is said where none shows: a trace does not say what work waited for, so "none in line" is not known.
 */
export function nowWords(now: StationNow, run: FactoryRun, time: Seconds): string {
  const said = [`${someOrNone(now.working)} working`]
  if (now.waiting > 0 || recordedFacts(run) === null) said.push(`${someOrNone(now.waiting)} in line`)
  if (now.held > 0) said.push(`${formatCount(now.held)} held`)
  if (now.inside > 0) said.push(`${formatCount(now.inside)} inside`)
  const state = now.state === 'closed' ? ' Closed.' : now.state === 'stopped' ? ' Stopped.' : ''
  const last = now.last ? ` Last: ${outcomeWords(now.last.outcome)}, ${clockBeside(run, now.last.time, time)}.` : ' Nothing has ended here yet.'
  return `${capitalized(said.join(', '))}.${state}${last}`
}

/** A line of a shape's log as the tab prints it: `logOf`'s line (src/factory/observe), in words. */
export interface LogWords {
  when: string
  work: string
  /** How long it took: to the end of the record, and "so far", for a visit that is still under way. */
  took: string
  /** How it ended, or what it is doing: "passed", "working", "read". */
  ended: string
  tone: Tone | 'open'
}

/** How a call that ended well is said in a log: what it did there. */
const CALL_DID: Record<string, string> = { context: 'read', memory: 'written', lesson: 'written' }

/**
 * True for a log whose visits are short: half of them took less than a minute (a store that is read, a model
 * that is called). Its lines say when to the second, so that two visits in one minute are told apart; a log of
 * visits that take minutes says when to the minute.
 */
export function logToSecond(visits: readonly ShapeVisit[]): boolean {
  const took = tookOf(visits)
  return took !== null && took.typical < 60
}

/**
 * The visit a line of the log is the line of. `logOf` gives one line for each visit of `visitsAt`, the latest
 * first: `at` is the line's place in that list. Found by its piece of work and its start when the two lists
 * are not of one length.
 */
export function visitOfLine(line: LogLine, at: number, visits: readonly ShapeVisit[]): ShapeVisit | undefined {
  const same = (visit: ShapeVisit | undefined): visit is ShapeVisit => visit !== undefined && visit.case === line.case && visit.start === line.time
  const mirrored = visits[visits.length - 1 - at]
  return same(mirrored) ? mirrored : visits.find(same)
}

/**
 * One line of a shape's log (11.4), in words: when, which piece of work, how long, how it ended; "so far" for a
 * visit that is still under way. The line is the pure half's (`logOf`). `visit`, the visit it is the line of,
 * says what the line does not: whether work that is still there is worked on or stands in line, and what a
 * call that ended well did there ("read", "written"). `withDay`: the run goes over midnight, so a time needs
 * its weekday. `toSecond`: when is said to the second (a run of one day only).
 */
export function logWords(line: LogLine, visit: ShapeVisit | undefined, reading: Reading, withDay: boolean, toSecond = false): LogWords {
  const clock = toSecond && !withDay ? clockToSecond(reading.run, line.time) : formatClock(reading.run, line.time)
  const open = line.working
  let ended = open ? (visit === undefined || visit.worked > NOTHING ? 'working' : 'in line') : outcomeWords(line.outcome)
  let tone: LogWords['tone'] = open ? 'open' : outcomeTone(line.outcome)
  if (!open && visit !== undefined && visit.call && (tone === 'good' || tone === 'plain')) {
    const item = itemById(reading.run, visit.item)
    const did = item ? CALL_DID[kindAt(item, visit.start)] : undefined
    if (did !== undefined) ended = did
  }
  if (!open && line.outcome === 'joined') tone = 'plain'
  return { when: withDay ? clock : clock.slice(4), work: line.work, took: `${spanWords(line.took)}${open ? ' so far' : ''}`, ended, tone }
}

/** The head of a shape's log: "Log, 48 visits", and with "Failed only" on how many of them are listed: "Log, 7 of 48 visits". */
export function logTitle(listed: number, all: number, failedOnly: boolean): string {
  const visits = countOf(all, 'visit', 'visits')
  return `Log, ${failedOnly ? `${formatCount(listed)} of ${visits}` : visits}`
}

/** True for a line that "failed only" keeps: its visit ended badly. */
export function lineFailed(line: LogLine): boolean {
  return !line.working && outcomeTone(line.outcome) === 'bad'
}

/** True when a run begins and ends on different days: a time of it needs its weekday. */
export function spansDays(run: FactoryRun): boolean {
  return formatClock(run, 0).slice(0, 3) !== formatClock(run, Math.max(0, run.ended)).slice(0, 3) || run.ended >= 86_400
}

/**
 * Which lines of a long list are in view: the first and one past the last to draw. `above` is how far the
 * list's top edge is above the top of what scrolls it, `height` how much of the page is in view.
 */
export function linesInView(count: number, lineHeight: number, above: number, height: number, spare = 8): { first: number; end: number } {
  if (!(count > 0) || !(lineHeight > 0)) return { first: 0, end: 0 }
  const first = Math.max(0, Math.min(count, Math.floor(above / lineHeight) - spare))
  const end = Math.max(first, Math.min(count, Math.ceil((above + Math.max(0, height)) / lineHeight) + spare))
  return { first, end }
}

export interface SparkSlice {
  /** Heights from 0 to 1 of the two bands, working under waiting. */
  working: number
  waiting: number
}

/** The two bands of a shape over the run, as heights of one small chart; null when nothing was ever there. */
export function sparkSlices(working: readonly number[], waiting: readonly number[]): { slices: SparkSlice[]; most: { working: number; waiting: number } } | null {
  const count = Math.min(working.length, waiting.length)
  let top = 0
  let mostWorking = 0
  let mostWaiting = 0
  for (let i = 0; i < count; i++) {
    top = Math.max(top, working[i] + waiting[i])
    mostWorking = Math.max(mostWorking, working[i])
    mostWaiting = Math.max(mostWaiting, waiting[i])
  }
  if (!(top > NOTHING)) return null
  const slices: SparkSlice[] = []
  for (let i = 0; i < count; i++) slices.push({ working: Math.max(0, working[i]) / top, waiting: Math.max(0, waiting[i]) / top })
  return { slices, most: { working: mostWorking, waiting: mostWaiting } }
}

/**
 * The small chart of a shape in words, for whoever cannot see it: "about 2 working and about 9 in line at the
 * most". A slice says how many there were on average while it lasted, so the most of them is said as "about",
 * in whole counts, and what never came to one as "less than 1"; the line is left out when hardly anything waited.
 */
export function overTimeWords(most: { working: number; waiting: number }): string {
  const about = (value: number): string => (value >= 0.5 ? `about ${formatCount(value)}` : 'less than 1')
  return `${about(most.working)} working${most.waiting > 0.05 ? ` and ${about(most.waiting)} in line` : ''} at the most`
}

/** A connector by the names of its ends: "Source control to CI pipeline". */
export function connectorName(graph: FactoryGraph, from: StationId, to: StationId): string {
  return `${capitalized(shapeName(graph, from))} to ${shapeName(graph, to)}`
}
