import type { FactoryGraph, RunReader } from '../../../../factory/engine'
import { formatClock, formatCount, formatMoney, formatSpan } from '../../../../factory/words'
import type { Tone } from '../../../../model/factory'
import type { FactoryRun, Seconds, StationId, WorkKindId } from '../../../../model/types'
import { inLineAtEnd, shapeName } from './verdict'

/**
 * The four charts of the Results dock on one time axis (docs/design/ai-factory-simulate.md, 3.6: charts over
 * time are the specification's 15.4, kept because they work), and the pieces of work of a run in one list. Pure:
 * no React, no store.
 *
 * Every line has `SLICES` values, one for each equal slice of the run on the stage. A line of the run it is
 * compared with (`twin`) is laid on the same slices, so the two can be drawn over each other.
 */

export const SLICES = 120

const HOUR = 3600
const DAY = 86_400
/** A shape gives way as the one that waits most only to one that leads by this much. */
const LEAD = 1.2
/** How many lines "Waiting in line" draws; the rest are counted in `more`. */
const WAITING_LINES = 4

export interface Line {
  id: string
  name: string
  values: number[]
  /** The same line of the compared run. */
  twin?: number[]
  /** What the twin comes to when its run ends, in words, as `last` is for the line: the "was" at the line's end. */
  twinLast?: string
  /**
   * What the line comes to when the run ends, in words: named at its right end, and the same number as the card
   * has (for the two lead-time lines the run's typical and slow lead time, not the last slice's). "none" where
   * there is no number.
   */
  last: string
  at?: StationId
  /** The tone a line with no shape is drawn in; with neither it is drawn in the colour of the text. */
  tone?: Tone
}

export interface Chart {
  id: 'waiting' | 'arrived' | 'leadTime' | 'spent'
  title: string
  unit: 'count' | 'time' | 'money'
  lines: Line[]
  /** "and 9 more". */
  more?: string
  /** A line at each budget. */
  levels?: Array<{ value: number; say: string }>
}

export interface TimeAxis {
  length: Seconds
  ticks: Array<{ at: Seconds; label: string }>
  nights: Array<[Seconds, Seconds]>
  marks: Array<{ at: Seconds; say: string }>
}

/** One piece of work, from entering to its end. */
export interface CaseRow {
  case: number
  /** What it entered as. */
  kind: WorkKindId
  born: Seconds
  /** Null while it is open. */
  ended: Seconds | null
  fate: 'done' | 'failed' | 'dropped' | 'open'
}

/* ---------------------------------------------------------- pieces of work */

/**
 * Every piece of work of a run in one list, in the order they entered: the reader's own list (`reader.cases()`),
 * as far as the charts read it. The view measures nothing itself (15.3): merged work counts by what became of
 * the item it joined because the reader says so.
 */
export function casesOf(reader: RunReader): CaseRow[] {
  return reader.cases().map((one): CaseRow => ({ case: one.case, kind: one.kind, born: one.born, ended: one.ended, fate: one.fate }))
}

/* ------------------------------------------------------------------ slices */

function zeros(): number[] {
  return new Array<number>(SLICES).fill(0)
}

function running(values: readonly number[]): number[] {
  let sum = 0
  return values.map((value) => (sum += value))
}

/** The slice of the axis a moment falls in. */
function sliceOf(time: Seconds, length: Seconds): number {
  return length > 0 ? Math.min(SLICES - 1, Math.max(0, Math.floor((time / length) * SLICES))) : 0
}

/** What is left of adding and taking away times is not a number of anything: under this a slice holds nothing. */
const DUST = 1e-9

/**
 * A measure of a run in the slices of an axis `length` long: a run of another length is cut or filled with
 * nothing. Never below zero: the reader's averages can come out a hair under it where nothing waits.
 */
function sliced(run: FactoryRun, reader: RunReader, measure: 'waiting' | 'cost', at: StationId | null, length: Seconds): number[] {
  if (!(length > 0) || !(run.ended > 0)) return zeros()
  const own = run.ended === length ? SLICES : Math.max(1, Math.round((run.ended / length) * SLICES))
  const raw = reader.series(measure, at, own)
  return zeros().map((_, i) => {
    const value = raw[i] ?? 0
    return value > DUST ? value : 0
  })
}

/** The value that the share `p` of a sorted list is below, as the engine's totals have it. */
function shareBelow(sorted: readonly number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
}

interface CaseLines {
  arrived: number[]
  done: number[]
  failed: number[]
  typical: number[]
  slow: number[]
}

/** What the list of pieces of work gives for each slice: cumulative arrived, done and failed; the lead time of what finished in it. */
function caseLines(reader: RunReader, length: Seconds): CaseLines {
  const arrived = zeros()
  const done = zeros()
  const failed = zeros()
  const leads: number[][] = []
  for (const row of casesOf(reader)) {
    if (row.born <= length) arrived[sliceOf(row.born, length)]++
    if (row.ended === null || row.ended > length) continue
    const slice = sliceOf(row.ended, length)
    if (row.fate === 'done') {
      done[slice]++
      ;(leads[slice] ??= []).push(row.ended - row.born)
    } else if (row.fate === 'failed') failed[slice]++
  }
  const typical = zeros()
  const slow = zeros()
  for (let i = 0; i < SLICES; i++) {
    const sorted = leads[i]?.sort((a, b) => a - b)
    // A slice in which nothing finished keeps the lead time before it; before the first, nothing.
    typical[i] = sorted ? shareBelow(sorted, 0.5) : i > 0 ? typical[i - 1] : 0
    slow[i] = sorted ? shareBelow(sorted, 0.95) : i > 0 ? slow[i - 1] : 0
  }
  return { arrived: running(arrived), done: running(done), failed: running(failed), typical, slow }
}

function lastOf(values: readonly number[]): number {
  return values.length > 0 ? values[values.length - 1] : 0
}

/* ------------------------------------------------------------------ charts */

/**
 * The four charts of "Over time", in the dock's order: Waiting in line, Arrived and done, Lead time of what
 * finished, Spent. With `compared`, every line has its twin.
 */
export function charts(run: FactoryRun, reader: RunReader, graph: FactoryGraph, compared?: { run: FactoryRun; reader: RunReader } | null): Chart[] {
  const length = Math.max(0, run.ended)
  const other = compared ?? null

  // Waiting in line: the four shapes that waited most.
  const waited = Object.entries(run.stations)
    .filter(([id, row]) => row.waited > 0 && graph.stations.has(id))
    .sort((a, b) => b[1].waited - a[1].waited)
  const atEnd = inLineAtEnd(run)
  const atEndWas = other ? inLineAtEnd(other.run) : null
  const waiting: Chart = {
    id: 'waiting',
    title: 'Waiting in line',
    unit: 'count',
    lines: waited.slice(0, WAITING_LINES).map(([id]) => {
      const values = sliced(run, reader, 'waiting', id, length)
      // The values are the average of each slice; the word at the line's end is how many wait when the run ends.
      const line: Line = { id, name: shapeName(graph, id), values, last: formatCount(atEnd.get(id) ?? 0), at: id }
      if (other && atEndWas) {
        line.twin = sliced(other.run, other.reader, 'waiting', id, length)
        line.twinLast = formatCount(atEndWas.get(id) ?? 0)
      }
      return line
    }),
  }
  if (waited.length > WAITING_LINES) waiting.more = `and ${formatCount(waited.length - WAITING_LINES)} more`

  // Arrived and done, and the lead time of what finished: from the list of pieces of work.
  const own = caseLines(reader, length)
  const twin = other ? caseLines(other.reader, length) : null
  const cumulative = (id: 'arrived' | 'done' | 'failed', name: string, tone: Tone): Line => {
    const line: Line = { id, name, values: own[id], last: formatCount(lastOf(own[id])), tone }
    if (twin) {
      line.twin = twin[id]
      line.twinLast = formatCount(lastOf(twin[id]))
    }
    return line
  }
  const arrived: Chart = { id: 'arrived', title: 'Arrived and done', unit: 'count', lines: [cumulative('arrived', 'Arrived', 'plain'), cumulative('done', 'Done', 'good')] }
  if (lastOf(own.failed) > 0 || (twin && lastOf(twin.failed) > 0)) arrived.lines.push(cumulative('failed', 'Failed', 'bad'))

  // The lines are of what finished in each slice (3.6). The word at their end is the run's own lead time, the
  // number the card has: the last slice may hold one piece of work, and its time is not the run's.
  const whole = run.totals.leadTime
  const wholeWas = other ? other.run.totals.leadTime : null
  const lead = (id: 'typical' | 'slow', name: string, tone: Tone): Line => {
    const line: Line = { id, name, values: own[id], last: whole ? formatSpan(whole[id]) : 'none', tone }
    if (twin) {
      line.twin = twin[id]
      line.twinLast = wholeWas ? formatSpan(wholeWas[id]) : 'none'
    }
    return line
  }
  const leadTime: Chart = { id: 'leadTime', title: 'Lead time of what finished', unit: 'time', lines: [lead('typical', 'Typical', 'plain'), lead('slow', 'Slow', 'warn')] }

  // Spent: the money so far, and what each one done has cost so far.
  const money = running(sliced(run, reader, 'cost', null, length))
  const each = money.map((spent, i) => (own.done[i] > 0 ? spent / own.done[i] : 0))
  // Two lines that must be told apart by more than their names: "Money" has no tone and is drawn in the colour
  // of the text, "Each done" in the plain tone.
  const moneyLine: Line = { id: 'money', name: 'Money', values: money, last: formatMoney(lastOf(money)) }
  const eachLine: Line = { id: 'each', name: 'Each done', values: each, last: lastOf(own.done) > 0 ? formatMoney(lastOf(each)) : 'none', tone: 'plain' }
  if (other && twin) {
    moneyLine.twin = running(sliced(other.run, other.reader, 'cost', null, length))
    eachLine.twin = moneyLine.twin.map((spent, i) => (twin.done[i] > 0 ? spent / twin.done[i] : 0))
    moneyLine.twinLast = formatMoney(lastOf(moneyLine.twin))
    eachLine.twinLast = lastOf(twin.done) > 0 ? formatMoney(lastOf(eachLine.twin)) : 'none'
  }
  const spent: Chart = { id: 'spent', title: 'Spent', unit: 'money', lines: [moneyLine, eachLine] }
  const levels: Array<{ value: number; say: string }> = []
  const seen = new Set<string>()
  for (const station of graph.stations.values()) {
    if (!(station.budget > 0)) continue
    const key = `${station.zone ?? ''}|${station.budget}`
    if (seen.has(key)) continue
    seen.add(key)
    levels.push({ value: station.budget, say: `Budget of ${station.zone === null ? 'the whole diagram' : shapeName(graph, station.zone)}: ${formatMoney(station.budget)}` })
  }
  if (levels.length > 0) spent.levels = levels.sort((a, b) => a.value - b.value)

  return [waiting, arrived, leadTime, spent]
}

/* -------------------------------------------------------------------- axis */

const HOUR_STEPS = [1, 2, 3, 6, 12]
const DAY_STEPS = [1, 2, 7, 14, 28, 56, 91, 182]
const MOST_TICKS = 14

/**
 * The hour a run begins at where its clock names none: 09:00, as the engine works such a run out and reads it
 * (`simulate.ts`, and `weekOffset` of the engine's measures). Only a scenario made by hand lacks the hour.
 */
const START_HOUR = 9

/** The hours people keep, as stretches of the run: Monday 09:00 to 17:00, Tuesday … */
function openHours(run: FactoryRun, office: FactoryGraph['office'], length: Seconds): Array<[Seconds, Seconds]> {
  const out: Array<[Seconds, Seconds]> = []
  if (!(office.to > office.from)) return out
  const clock = run.scenario.clock
  const offset = ((clock?.day ?? 0) * 24 + (clock?.hour ?? START_HOUR)) * HOUR
  for (let day = Math.floor(offset / DAY); day * DAY < offset + length; day++) {
    const weekday = ((day % 7) + 7) % 7
    if (!office.weekends && weekday >= 5) continue
    const opens = Math.max(0, day * DAY + office.from * HOUR - offset)
    const closes = Math.min(length, day * DAY + office.to * HOUR - offset)
    if (closes > opens) out.push([opens, closes])
  }
  return out
}

/**
 * What stands under every chart: the days or the hours, the nights (only when a shape that keeps office hours
 * takes part), and a tick for the marks of the run, one at most for each slice.
 */
export function timeAxis(run: FactoryRun, graph: FactoryGraph): TimeAxis {
  const length = Math.max(0, run.ended)
  const ticks: TimeAxis['ticks'] = []
  if (length > 0 && length <= 2 * DAY) {
    const step = (HOUR_STEPS.find((hours) => length / (hours * HOUR) <= MOST_TICKS) ?? 12) * HOUR
    const offset = (run.scenario.clock?.hour ?? START_HOUR) * HOUR
    for (let at = Math.ceil(offset / step) * step - offset; at <= length; at += step) ticks.push({ at, label: formatClock(run, at).split(' ')[1] })
  } else if (length > 0) {
    const days = DAY_STEPS.find((step) => length / (step * DAY) <= MOST_TICKS) ?? 364
    for (let at = 0, n = 0; at <= length; at += days * DAY, n++) ticks.push({ at, label: days < 7 ? formatClock(run, at).split(' ')[0] : `Day ${formatCount(n * days + 1)}` })
  }

  const nights: TimeAxis['nights'] = []
  let office = false
  for (const station of graph.stations.values()) if (station.role !== 'none' && station.hours === 'office') office = true
  if (office && length > 0) {
    let from = 0
    for (const [opens, closes] of openHours(run, graph.office, length)) {
      if (opens > from) nights.push([from, opens])
      from = closes
    }
    if (length > from) nights.push([from, length])
  }

  const bySlice = new Map<number, { at: Seconds; say: string; n: number }>()
  for (const mark of run.marks) {
    if (!(mark.time >= 0 && mark.time <= length)) continue
    const slice = sliceOf(mark.time, length)
    const first = bySlice.get(slice)
    if (first) first.n++
    else bySlice.set(slice, { at: mark.time, say: mark.say, n: 1 })
  }
  const marks = [...bySlice.values()].sort((a, b) => a.at - b.at).map(({ at, say, n }) => ({ at, say: n > 1 ? `${say} (and ${formatCount(n - 1)} more)` : say }))

  return { length, ticks, nights, marks }
}

/* -------------------------------------------------------------- waits most */

/**
 * The shape work has waited at longest up to a moment (`reader.totals(until).bottleneck`); it gives way to another
 * only when that one leads by a fifth. `held`: the shape that had the plate until now. Each new moment is one
 * pass over the record.
 */
export function waitsMostSoFar(reader: RunReader, graph: FactoryGraph, until: Seconds, held?: StationId | null): StationId | null {
  const leader = reader.totals(until).bottleneck
  if (leader === null || !graph.stations.has(leader)) return null
  if (held === null || held === undefined || held === leader || !graph.stations.has(held)) return leader
  const kept = reader.station(held, until).waited
  return kept > 0 && reader.station(leader, until).waited < kept * LEAD ? held : leader
}
