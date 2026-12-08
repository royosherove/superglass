import type { TraceRow } from '../../../../factory/observe/trace'
import type { WorkRow } from '../../../../factory/observe/work'
import { formatClock, formatMoney } from '../../../../factory/words'
import { outcomeTone } from '../../../../model/factory'
import type { Tone } from '../../../../model/factory'
import type { RunSpan, ScenarioClock, Seconds, WorkKindId } from '../../../../model/types'
import type { BarsShow } from '../store'

/**
 * Where the bars of the Trace dock are (docs/design/ai-factory-observe.md, 3.4 "Bars", "Zoom and scroll" and
 * wireframe f): every mark of every listed row in pixels across the bars' column, and the ruler's ticks. One
 * function for every measure. Pure: no React, no stores, no DOM.
 *
 * - By time the axis is the run's own seconds: a row's bars are where its time is.
 * - By cost the axis is money: each bar begins where what was spent before it ends, and a
 *   row's bar spans the bars of the rows under it, which are laid end to end from its left edge. What a row
 *   spent itself is what is left at its right.
 * - At zoom 1 everything listed fits the width. `offset` is how far along the bars are scrolled, in the axis's
 *   unit, from where what is listed begins.
 */

/** A row of the dock: a row of a trace, or a piece of work in the list of all work. */
export type BarsRow = TraceRow | WorkRow

/** Room kept clear at the two ends of the bars, in pixels: a diamond at the very start, a cap after the very end. */
export const BARS_INSET = { left: 4, right: 8 } as const
/** Anything shorter than this is drawn this wide, in pixels. */
export const MIN_BAR = 2
/** The width (and the height) of the diamond that stands for no time at all. */
export const DIAMOND = 5
/** The width of the cap that says how a row ended. */
export const CAP = 3
/** A held bar carries its reason's glyph from this width on. */
export const GLYPH_FROM = 16
/** Ticks are at least this far apart, in pixels. */
export const TICK_GAP = 96
/** How far past the two edges a bar is still laid out, in pixels: what is further out is cut off there. */
const OVERHANG = 16

export interface BarPiece {
  /**
   * work: being worked on. out: worked on while a call was out. wait: in line. hold: held, for `reason`.
   * none: no time at all, a diamond centred on `x`. inside: the bracket over a stay inside a shape, or over a
   * piece of work in its own trace.
   */
  kind: 'work' | 'out' | 'wait' | 'hold' | 'none' | 'inside'
  /** Its left edge (for `none`: its centre) and its width, in pixels across the bars. */
  x: number
  w: number
  reason?: RunSpan['reason']
}

export interface BarRow {
  /** The kind of work, which gives the bar its colour. */
  kind: WorkKindId
  pieces: BarPiece[]
  /** The cap after its right end, in the tone of how it ended. Null for plain, and for a row that has not ended. */
  cap: { x: number; tone: Exclude<Tone, 'plain'> } | null
}

export interface BarTick {
  x: number
  /** Where it is on the axis: seconds into the run, or dollars. */
  value: number
  label: string
}

export interface BarLayout {
  measure: BarsShow
  width: number
  /** Where what is listed begins and ends on the axis: seconds into the run, or dollars from nothing. */
  lo: number
  hi: number
  /** The zoom and the offset as they were used: a zoom under 1 is 1, an offset past the end is the end. */
  zoom: number
  offset: number
  /** Pixels for one unit of the axis, and where `lo` is: x = x0 + (value - lo) × scale. */
  scale: number
  x0: number
  /** The shortest bar that has a length, in the axis's unit; 0 when none has. */
  shortest: number
  /** The first row laid out, and the rows from it on. */
  first: number
  rows: BarRow[]
  ticks: BarTick[]
  /** The distance between two ticks, in the axis's unit. */
  step: number
}

export interface BarLayoutOptions {
  bars: BarsShow
  /** 1: everything listed fits the width. */
  zoom: number
  /** How far along the bars are scrolled, in the axis's unit. */
  offset: number
  /** The width of the bars' column, in pixels. */
  width: number
  /** How long the run went on: a piece of work that is still open reaches to here. */
  ended: Seconds
  /** When the run starts, for the clock times on the ticks. Monday at 09:00 when absent, as the engine reads a clock that names no hour. */
  clock?: Pick<ScenarioClock, 'day' | 'hour'>
  /** Lay out these rows only (the ones in view): the first, and how many. All of them when absent. */
  first?: number
  count?: number
}

/* ---------------------------------------------------------------------- the axis */

/** Where every listed row is on the axis, before any zoom: the same for every width. */
export interface BarAxis {
  measure: BarsShow
  lo: number
  hi: number
  /** Two numbers a row: where its bar begins and where it ends. */
  at: Float64Array
  shortest: number
}

function isTraceRow(row: BarsRow): row is TraceRow {
  return 'id' in row
}

function finite(value: number, otherwise = 0): number {
  return Number.isFinite(value) ? value : otherwise
}

/** A row that is drawn as a bracket over what is under it: a stay inside a shape, and the piece of work in its own trace. */
function isBracket(row: BarsRow): boolean {
  return isTraceRow(row) && (row.type === 'inside' || row.type === 'work')
}

/** What a row cost: for a row of a trace, with everything under it. */
function costOf(row: BarsRow): number {
  return Math.max(0, finite(isTraceRow(row) ? row.costAll : row.cost))
}

const axes = new WeakMap<readonly BarsRow[], { ended: Seconds; axis: BarAxis }[]>()

/**
 * Where every listed row is on the axis of a measure, and how short the shortest bar is. Remembered for a list
 * of rows, so the bars, the ruler and the zoom all read one pass.
 */
export function barAxis(rows: readonly BarsRow[], measure: BarsShow, ended: Seconds): BarAxis {
  const known = axes.get(rows)
  const found = known?.find((entry) => entry.axis.measure === measure && entry.ended === ended)
  if (found) return found.axis
  const axis = measure === 'time' ? timeAxis(rows, ended) : costAxis(rows)
  // One list of rows is asked about in at most three measures, and for a run that grows with a new end each time.
  const kept = (known ?? []).filter((entry) => entry.axis.measure !== measure)
  kept.push({ ended, axis })
  axes.set(rows, kept)
  return axis
}

function timeAxis(rows: readonly BarsRow[], ended: Seconds): BarAxis {
  const at = new Float64Array(rows.length * 2)
  let lo = Infinity
  let hi = -Infinity
  let shortest = Infinity
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    let start: number
    let end: number
    if (isTraceRow(row)) {
      start = finite(row.start)
      end = finite(row.end, start)
    } else {
      start = finite(row.born)
      end = row.ended === null ? finite(ended, start) : finite(row.ended, start)
    }
    if (end < start) end = start
    at[i * 2] = start
    at[i * 2 + 1] = end
    if (start < lo) lo = start
    if (end > hi) hi = end
    if (isBracket(row) || row.segments.length === 0) {
      if (end > start && end - start < shortest) shortest = end - start
      continue
    }
    for (const segment of row.segments) {
      const length = segment.end - segment.start
      if (length > 0 && length < shortest) shortest = length
    }
  }
  if (rows.length === 0) return { measure: 'time', lo: 0, hi: 0, at, shortest: 0 }
  return { measure: 'time', lo, hi, at, shortest: Number.isFinite(shortest) ? shortest : 0 }
}

/**
 * By cost: the rows lie end to end. A row begins where the row before it on its level ends; the first row under
 * a row begins where that row does.
 */
function costAxis(rows: readonly BarsRow[]): BarAxis {
  const at = new Float64Array(rows.length * 2)
  /** Where the next row of each depth begins. */
  const next: number[] = [0]
  let hi = 0
  let shortest = Infinity
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const depth = isTraceRow(row) ? Math.max(0, Math.floor(finite(row.depth))) : 0
    // A row deeper than the one before it by more than a level starts where the nearest row above it does.
    let level = Math.min(depth, next.length - 1)
    while (level > 0 && next[level] === undefined) level--
    const start = next[level] ?? 0
    const amount = costOf(row)
    const end = start + amount
    at[i * 2] = start
    at[i * 2 + 1] = end
    next.length = depth + 2
    for (let d = level + 1; d <= depth; d++) next[d] = start
    next[depth] = end
    next[depth + 1] = start
    if (end > hi) hi = end
    if (amount > 0 && amount < shortest) shortest = amount
  }
  return { measure: 'cost', lo: 0, hi, at, shortest: Number.isFinite(shortest) ? shortest : 0 }
}

/* --------------------------------------------------------------------- the layout */

/** The pixels for one unit of the axis and the pixel its start is at, for a zoom, an offset and a width. */
export function barScale(axis: Pick<BarAxis, 'lo' | 'hi'>, zoom: number, offset: number, width: number): { zoom: number; offset: number; scale: number; x0: number } {
  const span = axis.hi - axis.lo
  const inner = Math.max(1, finite(width) - BARS_INSET.left - BARS_INSET.right)
  // Nothing has a length (a run of no time, nothing spent): there is nothing to zoom into, and one unit fills the width.
  if (!(span > 0)) return { zoom: 1, offset: 0, scale: inner, x0: BARS_INSET.left }
  const used = Math.max(1, finite(zoom, 1))
  const scale = (inner * used) / span
  const along = Math.min(Math.max(0, finite(offset)), span * (1 - 1 / used))
  return { zoom: used, offset: along, scale, x0: BARS_INSET.left - along * scale }
}

/** Where a value of the axis is, in pixels across the bars. */
export function xOf(layout: Pick<BarLayout, 'lo' | 'scale' | 'x0'>, value: number): number {
  return layout.x0 + (value - layout.lo) * layout.scale
}

/** The value of the axis at a pixel across the bars. */
export function valueAt(layout: Pick<BarLayout, 'lo' | 'scale' | 'x0'>, x: number): number {
  return layout.lo + (x - layout.x0) / layout.scale
}

/** Where every mark of every row is, in pixels across, and the ruler's ticks. */
export function layoutBars(rows: readonly BarsRow[], opts: BarLayoutOptions): BarLayout {
  const measure = opts.bars
  const width = Math.max(0, finite(opts.width))
  const axis = barAxis(rows, measure, opts.ended)
  const { zoom, offset, scale, x0 } = barScale(axis, opts.zoom, opts.offset, width)
  const frame = { lo: axis.lo, scale, x0 }

  const first = Math.min(rows.length, Math.max(0, Math.floor(finite(opts.first ?? 0))))
  const last = opts.count === undefined ? rows.length : Math.min(rows.length, first + Math.max(0, Math.floor(finite(opts.count))))
  const laid: BarRow[] = []
  for (let i = first; i < last; i++) {
    const row = rows[i]
    const start = axis.at[i * 2]
    const end = axis.at[i * 2 + 1]
    laid.push(measure === 'time' ? timeRow(row, start, end, frame, width) : costRow(row, start, end, frame, width))
  }

  const { ticks, step } = ticksOf(measure, frame, width, opts.clock, axis.hi)
  return { measure, width, lo: axis.lo, hi: axis.hi, zoom, offset, scale, x0, shortest: axis.shortest, first, rows: laid, ticks, step }
}

type Frame = Pick<BarLayout, 'lo' | 'scale' | 'x0'>

/** A bar from one value to another, at least 2 px wide and cut off a little past the edges. Null when none of it is in view. */
function bar(kind: BarPiece['kind'], from: number, to: number, frame: Frame, width: number): BarPiece | null {
  const left = xOf(frame, from)
  const right = Math.max(xOf(frame, to), left + MIN_BAR)
  if (right < -OVERHANG || left > width + OVERHANG) return null
  const x = Math.max(left, -OVERHANG)
  return { kind, x, w: Math.min(right, width + OVERHANG) - x }
}

function diamond(at: number, frame: Frame, width: number): BarPiece | null {
  const x = xOf(frame, at)
  if (x + DIAMOND / 2 < 0 || x - DIAMOND / 2 > width) return null
  return { kind: 'none', x, w: DIAMOND }
}

const WORST: Record<Tone, number> = { plain: 0, good: 1, warn: 2, bad: 3 }

/** The tone of how a row ended: its outcome's; for a fold the worst of its calls'; for a piece of work that failed, bad. */
function toneOf(row: BarsRow): Tone {
  if (!isTraceRow(row)) {
    if (row.fate === 'open') return 'plain'
    return row.fate === 'failed' ? 'bad' : outcomeTone(row.outcome)
  }
  let tone: Tone = row.outcome === undefined ? 'plain' : outcomeTone(row.outcome)
  if (row.outcomes) {
    for (const [name, count] of Object.entries(row.outcomes)) {
      const one = outcomeTone(name)
      if (count > 0 && WORST[one] > WORST[tone]) tone = one
    }
  }
  return tone
}

/** The cap after the right end of what a row draws. `right` is that end in pixels, before anything was cut off. */
function capOf(row: BarsRow, right: number, width: number): BarRow['cap'] {
  const tone = toneOf(row)
  if (tone === 'plain' || right + CAP < 0 || right > width) return null
  return { x: right, tone }
}

function timeRow(row: BarsRow, start: number, end: number, frame: Frame, width: number): BarRow {
  const pieces: BarPiece[] = []
  /** The right end of what is drawn, in pixels, whether or not it is in view. */
  let right = -Infinity
  const add = (kind: BarPiece['kind'], from: number, to: number, reason?: RunSpan['reason']): void => {
    right = Math.max(right, xOf(frame, to), xOf(frame, from) + MIN_BAR)
    const piece = bar(kind, from, to, frame, width)
    if (!piece) return
    if (reason !== undefined) piece.reason = reason
    pieces.push(piece)
  }
  /** Where the last diamond is: moments are taken in order, so two on the same pixel follow each other. */
  let lastDiamond = -Infinity
  const addDiamond = (at: number): void => {
    const x = xOf(frame, at)
    right = Math.max(right, x + DIAMOND / 2)
    const piece = diamond(at, frame, width)
    // Two moments on the same pixel are one diamond.
    if (!piece || piece.x - lastDiamond < 1) return
    lastDiamond = piece.x
    pieces.push(piece)
  }

  if (isBracket(row) || row.segments.length === 0) {
    if (end > start) add(isBracket(row) ? 'inside' : 'work', start, end)
    else addDiamond(start)
  } else {
    const moments: number[] = []
    const stretches: Array<[number, number]> = []
    for (const segment of row.segments) {
      const from = finite(segment.start, start)
      const to = finite(segment.end, from)
      if (to > from) {
        add(segment.kind, from, to, segment.kind === 'hold' ? segment.reason : undefined)
        stretches.push([from, to])
      } else {
        moments.push(from)
      }
    }
    if (moments.length > 0) {
      // A moment of no time is a diamond, unless a bar of the same row already covers it. One sweep, in order of time.
      moments.sort((a, b) => a - b)
      stretches.sort((a, b) => a[0] - b[0])
      let reach = -Infinity
      let seen = 0
      for (const moment of moments) {
        while (seen < stretches.length && stretches[seen][0] <= moment) reach = Math.max(reach, stretches[seen++][1])
        if (reach < moment) addDiamond(moment)
      }
    }
  }
  return { kind: row.kind, pieces, cap: Number.isFinite(right) ? capOf(row, right, width) : null }
}

function costRow(row: BarsRow, start: number, end: number, frame: Frame, width: number): BarRow {
  if (!(end > start)) return { kind: row.kind, pieces: [], cap: null }
  const piece = bar('work', start, end, frame, width)
  const right = Math.max(xOf(frame, end), xOf(frame, start) + MIN_BAR)
  return { kind: row.kind, pieces: piece ? [piece] : [], cap: capOf(row, right, width) }
}

/* ---------------------------------------------------------------------- the ticks */

const MINUTE = 60
const HOUR = 3600
const DAY = 86_400
const WEEK = 7 * DAY

/** The round steps of a clock, in seconds. */
const TIME_STEPS: readonly number[] = [
  0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5,
  1, 2, 5, 10, 15, 30,
  MINUTE, 2 * MINUTE, 5 * MINUTE, 10 * MINUTE, 15 * MINUTE, 30 * MINUTE,
  HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR,
  DAY, 2 * DAY, 7 * DAY, 14 * DAY, 28 * DAY,
]

/** The smallest round step that keeps ticks `TICK_GAP` apart: 1, 2 or 5 times a power of ten, from `least` up. */
function roundStep(scale: number, least: number): number {
  const wanted = TICK_GAP / scale
  if (!(wanted > least)) return least
  const power = 10 ** Math.floor(Math.log10(wanted))
  for (const times of [1, 2, 5, 10]) {
    if (power * times >= wanted) return Math.max(least, power * times)
  }
  return Math.max(least, power * 10)
}

function timeStep(scale: number): number {
  const wanted = TICK_GAP / scale
  for (const step of TIME_STEPS) {
    if (step >= wanted) return step
  }
  // Longer than four weeks between ticks: whole weeks, by the same round numbers.
  return roundStep(scale * 7 * DAY, 4) * 7 * DAY
}

/** How many decimals a step needs to be told from the next: 0.5 one, 0.02 two. */
function decimalsOf(step: number): number {
  for (let places = 0; places <= 6; places++) {
    const shifted = step * 10 ** places
    if (Math.abs(shifted - Math.round(shifted)) < 1e-9) return places
  }
  return 6
}

/** The ticks in view. `hi`: where the axis ends; when it has no length there is a single tick, where everything is. */
function ticksOf(measure: BarsShow, frame: Frame, width: number, clock: BarLayoutOptions['clock'], hi: number): { ticks: BarTick[]; step: number } {
  const ticks: BarTick[] = []
  if (!(width > 0) || !(frame.scale > 0) || !Number.isFinite(frame.scale)) return { ticks, step: 0 }
  const from = valueAt(frame, 0)
  const to = valueAt(frame, width)

  if (!(hi > frame.lo)) {
    const label =
      measure === 'cost'
        ? formatMoney(0)
        : formatClock({ day: Math.floor(finite(clock?.day ?? 0)), hour: finite(clock?.hour ?? 9), lasts: 0, seed: 0 }, frame.lo).split(' ')[1]
    return { ticks: [{ x: xOf(frame, frame.lo), value: frame.lo, label }], step: 0 }
  }

  if (measure === 'cost') {
    const step = roundStep(frame.scale, 1e-6)
    const places = decimalsOf(step)
    const begin = Math.max(0, Math.ceil(from / step - 1e-9))
    const end = Math.min(begin + 400, Math.floor(to / step + 1e-9))
    for (let k = begin; k <= end; k++) {
      const value = k * step
      // Under a cent a sum is said to the digit its step needs: "$0.004", where words.ts would round.
      const label = step >= 0.01 || value === 0 ? formatMoney(value) : `$${value.toFixed(places)}`
      ticks.push({ x: xOf(frame, value), value, label })
    }
    return { ticks, step }
  }

  const step = timeStep(frame.scale)
  const day = Math.floor(finite(clock?.day ?? 0))
  // A clock that names no hour is read as the engine works such a run out: from 09:00.
  const hour = finite(clock?.hour ?? 9)
  /** Seconds from the midnight that begins the Monday of the run's first week to the run's start. */
  const base = day * DAY + hour * HOUR
  const said: ScenarioClock = { day, hour, lasts: 0, seed: 0 }
  const places = decimalsOf(step)
  const begin = Math.ceil((base + from) / step - 1e-9)
  const end = Math.min(begin + 400, Math.floor((base + to) / step + 1e-9))
  /** Whether what is in view of the run goes over a midnight: then a tick says its day where the day is new. */
  const days = Math.floor((base + Math.max(from, frame.lo)) / DAY) !== Math.floor((base + Math.min(to, hi)) / DAY)
  /**
   * Whether what is listed is longer than a week: then a weekday comes round again, and a tick says which week
   * of the run it is in where the week is new. The run's first week is the one it starts in, Monday to Sunday.
   */
  const weeks = hi - frame.lo > WEEK
  for (let k = begin; k <= end; k++) {
    // To the millisecond: a tick is a whole number of steps from that Monday, whatever the arithmetic left over.
    const moment = Math.round(k * step * 1000) / 1000
    const value = moment - base
    const minute = Math.floor(moment / MINUTE + 1e-9)
    // Half a second into its minute, so that the minute is never the one before.
    const [weekday, time] = formatClock(said, minute * MINUTE - base + 0.5).split(' ')
    const midnight = Math.abs(moment / DAY - Math.round(moment / DAY)) < 1e-9
    const week = Math.floor(moment / WEEK + 1e-9) + 1
    /** The first tick in view, and the first tick of each week after it. */
    const newWeek = k === begin || Math.floor((moment - step) / WEEK + 1e-9) + 1 !== week
    let label: string
    // From a step of a week on every tick is a Monday: what tells one from the next is its week.
    if (step >= WEEK) label = `Week ${week}`
    else if (step >= DAY) label = weeks && newWeek ? `${weekday}, week ${week}` : weekday
    else if (days && midnight) label = weeks && Math.abs(moment / WEEK - Math.round(moment / WEEK)) < 1e-9 ? `${weekday}, week ${week}` : weekday
    else {
      const seconds = step < MINUTE ? `:${(moment - minute * MINUTE).toFixed(places).padStart(places > 0 ? places + 3 : 2, '0')}` : ''
      label = days && k === begin ? `${weekday} ${time}${seconds}` : `${time}${seconds}`
    }
    ticks.push({ x: xOf(frame, value), value, label })
  }
  return { ticks, step }
}
