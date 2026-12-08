import type { Axis, Cell } from './axes.ts'
import { AXES, AXIS_NAMES, can } from './axes.ts'

/** Some values of some axes that are wanted together in one row. */
type Together = Partial<Cell>

/** How many cells are drawn by lot for each row: the one that holds the most still wanted is taken. */
const DRAWN = 400
/** How often a cell is filled by lot round what is wanted before the generator says it cannot be. */
const FILLS = 500

/** Every choice of `count` axes out of `axes`, in their order. */
function choices(axes: readonly Axis[], count: number): Axis[][] {
  if (count === 0) return [[]]
  return axes.flatMap((axis, at) => choices(axes.slice(at + 1), count - 1).map((rest) => [axis, ...rest]))
}

/** Every way the given axes can stand together that `can` be. */
function waysOf(axes: readonly Axis[]): Together[] {
  let ways: Together[] = [{}]
  for (const axis of axes) ways = ways.flatMap((way) => AXES[axis].map((value) => ({ ...way, [axis]: value }))).filter(can)
  return ways
}

/**
 * What a cover must hold: every `strength` values of the `strong` axes that can be together, and every pair of
 * values of all axes.
 */
export function wanted(strong: readonly Axis[], strength: number): Together[] {
  const sets = [...(strength > 2 ? choices(strong, strength) : []), ...choices(AXIS_NAMES, 2)]
  return sets.flatMap(waysOf)
}

export const holds = (row: Cell, together: Together): boolean => (Object.keys(together) as Axis[]).every((axis) => row[axis] === together[axis])

/** A generator of numbers from 0 up to 1 that gives the same numbers for the same seed. */
function lot(seed: number): () => number {
  let now = seed
  return () => (now = (now * 1103515245 + 12345) & 0x7fffffff) / 0x80000000
}

/** A whole cell by lot round the values given. */
function filled(round: Together, next: () => number): Cell {
  for (let tries = 0; tries < FILLS; tries++) {
    const cell = Object.fromEntries(AXIS_NAMES.map((axis) => [axis, round[axis] ?? AXES[axis][Math.floor(next() * AXES[axis].length)]])) as Cell
    if (can(cell)) return cell
  }
  throw new Error(`No cell can be made round ${JSON.stringify(round)}: a rule of can() forbids what the cover wants.`)
}

/** The values a cell has on some axes, as one word. */
const wordOf = (axes: readonly Axis[], cell: Together): string => axes.map((axis) => cell[axis]).join('|')

/**
 * THE CUT OF THE PRODUCT: rows that hold everything `wanted`, found greedily: of some cells drawn by lot the
 * one that holds the most still wanted becomes a row; where none of them helps, a row is made round the first
 * thing still wanted. The same seed gives the same rows.
 */
export function cover(strong: readonly Axis[], strength: number, seed: number): Cell[] {
  const next = lot(seed)
  // What is still wanted, by the axes it is of: a cell is held against each set of axes once.
  const open = new Map<string, { axes: Axis[]; left: Map<string, Together> }>()
  for (const together of wanted(strong, strength)) {
    const axes = Object.keys(together) as Axis[]
    const set = open.get(axes.join('|')) ?? { axes, left: new Map<string, Together>() }
    open.set(axes.join('|'), set)
    set.left.set(wordOf(axes, together), together)
  }
  const sets = [...open.values()]
  const gain = (cell: Cell): number => sets.filter(({ axes, left }) => left.has(wordOf(axes, cell))).length
  const rows: Cell[] = []
  for (;;) {
    const first = sets.find(({ left }) => left.size > 0)
    if (!first) return rows
    let best = filled(first.left.values().next().value as Together, next)
    let most = gain(best)
    for (let drawn = 0; drawn < DRAWN; drawn++) {
      const cell = filled({}, next)
      const count = gain(cell)
      if (count > most) [best, most] = [cell, count]
    }
    rows.push(best)
    for (const { axes, left } of sets) left.delete(wordOf(axes, best))
  }
}
