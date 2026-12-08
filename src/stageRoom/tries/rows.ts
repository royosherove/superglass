import type { RoomId } from '../ranks.ts'
import type { Cell } from './axes.ts'
import { FAULT_AXES } from './axes.ts'
import { cover } from './cover.ts'
import { shownBy } from './shown.ts'

/** The lot's seed: fixed, so that a row keeps its number from run to run. */
const SEED = 12345

/** LONG: every four values of the six axes of the faults, and every pair of values of all axes. */
export const ROWS: readonly Cell[] = cover(FAULT_AXES, 4, SEED)

/** The lot of pairs: every pair of values of all axes. */
export const PAIRS: readonly Cell[] = cover(FAULT_AXES, 2, SEED)

/** The rows in which a thing is brought up: ./rows.test.ts holds that every id has one at each window. */
export function rowsShowing(id: RoomId, rows: readonly Cell[] = ROWS): Cell[] {
  const { axis, value } = shownBy(id)
  return rows.filter((row) => row[axis] === value)
}
