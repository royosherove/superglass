import { formatMoney, formatSpan } from '../../../../factory/words'
import type { ChartUnit } from './scale'

/**
 * What is named on the axes of a chart in the Results dock (docs/design/ai-factory-simulate.md, 10.1): the few
 * values of the value axis, how a value is said, and which of the days or hours under a chart are written out.
 * Pure.
 */

const MINUTE = 60
const HOUR = 3600
const DAY = 86_400

/** Under this height (px) a chart names the top of its axis alone; from it on, zero as well. */
const ROOM_FOR_TWO = 28
/** From this height on a chart names the half too. */
const ROOM_FOR_THREE = 56

function near(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
}

/** True when a length of time reads exactly as `formatSpan` says it: one decimal under ten of its unit, whole from there on. */
function saidExactly(seconds: number): boolean {
  const each = seconds >= DAY ? DAY : seconds >= HOUR ? HOUR : seconds >= MINUTE ? MINUTE : 1
  const many = seconds / each
  const kept = many < 9.95 ? Math.round(many * 10) / 10 : Math.round(many)
  return near(many, kept)
}

/**
 * The values to name on an axis from zero to `top`, from the bottom up: zero, the top, and between them the
 * half when it is a number worth naming: a whole count, a sum in whole cents, a time that is said exactly. A
 * low chart (`room`, its height in px) names fewer: zero and the top, then the top alone. An axis with no top
 * has zero alone.
 */
export function valueTicks(top: number, unit: ChartUnit, room = Number.POSITIVE_INFINITY): number[] {
  if (!(top > 0) || !Number.isFinite(top)) return [0]
  if (room < ROOM_FOR_TWO) return [top]
  const half = top / 2
  const worthNaming =
    unit === 'count' ? Number.isInteger(half) : unit === 'money' ? half >= 0.01 && near(half * 100, Math.round(half * 100)) : saidExactly(half)
  return room >= ROOM_FOR_THREE && worthNaming ? [0, half, top] : [0, top]
}

/**
 * A value of a chart in words, as the rest of the interface says it: a time as "2.5 h", a sum as "$6.50", a
 * count whole and grouped ("1,250"), or with one decimal while it is under ten and not whole ("2.4": so many
 * waited on average in a slice of the run). What is no number reads as a dash.
 */
export function sayValue(value: number, unit: ChartUnit): string {
  if (unit === 'time') return formatSpan(value)
  if (unit === 'money') return formatMoney(value)
  if (!Number.isFinite(value)) return '–'
  const tenth = Math.round(value * 10) / 10
  if (Math.abs(tenth) < 9.95 && !Number.isInteger(tenth)) return tenth.toFixed(1)
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/**
 * Which of the ticks under a chart get their name written, as indexes into `ticks`: every one when they fit,
 * else every second, every third and so on, so that no name runs into the next one or past the right end. A
 * name starts at its tick. `width`: the axis in px; `letter`: the width of one character of the names.
 */
export function namedTicks(ticks: ReadonlyArray<{ at: number; label: string }>, length: number, width: number, letter = 6.5): number[] {
  if (!(length > 0) || !(width > 0)) return []
  const gap = letter
  const from = (i: number) => (ticks[i].at / length) * width
  const to = (i: number) => from(i) + ticks[i].label.length * letter
  for (let every = 1; every <= ticks.length; every++) {
    const named: number[] = []
    let fits = true
    for (let i = 0; i < ticks.length && fits; i += every) {
      if (to(i) > width) continue
      if (named.length > 0 && from(i) < to(named[named.length - 1]) + gap) fits = false
      else named.push(i)
    }
    if (fits) return named
  }
  return []
}

/**
 * Tops for labels of a given height that want to stand at `wanted` (px from the top) and may not overlap or
 * leave the room from 0 to `room`: each as near to where it wants to be as the others allow, in the order
 * given. When the room is too small for all of them they are spread evenly over it and do overlap.
 */
export function spread(wanted: readonly number[], height: number, room: number): number[] {
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a] - wanted[b] || a - b)
  const last = Math.max(0, room - height)
  const tops = new Array<number>(wanted.length).fill(0)
  if (order.length === 0) return tops
  if (order.length * height > room) {
    const step = order.length > 1 ? last / (order.length - 1) : 0
    order.forEach((index, place) => (tops[index] = place * step))
    return tops
  }
  // Downwards: nothing above its want or on top of the one before. Then upwards: nothing past the foot.
  let floor = 0
  for (const index of order) {
    tops[index] = Math.max(floor, Math.min(last, wanted[index]))
    floor = tops[index] + height
  }
  let ceiling = last
  for (let place = order.length - 1; place >= 0; place--) {
    const index = order[place]
    tops[index] = Math.min(tops[index], ceiling)
    ceiling = tops[index] - height
  }
  return tops
}

/**
 * The mark of a run that falls in a slice of its axis (`slices` equal slices of `length`), for the read-out at
 * the rule; undefined when none does. Marks past either end count for the first and the last slice.
 */
export function markIn<Mark extends { at: number }>(marks: readonly Mark[], length: number, slice: number, slices: number): Mark | undefined {
  if (!(length > 0) || !(slices > 0)) return undefined
  return marks.find((mark) => Math.min(slices - 1, Math.max(0, Math.floor((mark.at / length) * slices))) === slice)
}
