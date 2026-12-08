import type { RoomId } from '../ranks.ts'
import { READ_AS_FIXED, RANKS } from '../ranks.ts'
import type { Axis, Cell } from './axes.ts'

/*
 * WHAT BRINGS A THING UP, and which things a cell brings up. Apart from ./rows.ts, so that the browser file
 * names the things of a row without drawing the lot.
 */

/** A cell as the app opens it: what a fault row's cell leaves unsaid. */
export const AS_OPENED: Cell = {
  window: '1280 x 720',
  'flat or 3D': 'flat',
  view: 'Build',
  selection: 'nothing',
  'the diagram in hand': 'the top one',
  microphone: 'off',
  'side panel': 'open',
  dock: 'closed',
  'what is shown': 'usual',
  'the camera': 'as opened',
  'text size': 'the usual step',
  'a message': 'none',
  deviceScaleFactor: '1',
  'what is brought up': 'nothing',
}

const THINGS = [...RANKS, ...READ_AS_FIXED]

/** What brings a thing up, as the lists of ../ranks.ts say it. */
export function shownBy(id: RoomId): { axis: Axis; value: string } {
  return THINGS.find((row) => row.id === id)!.shownBy
}

/** The things a cell brings up: `-g <id>` runs the rows whose title names the thing. */
export function shownIn(cell: Partial<Cell>): RoomId[] {
  const whole: Record<string, string> = { ...AS_OPENED, ...cell }
  return THINGS.filter((row) => whole[row.shownBy.axis] === row.shownBy.value).map((row) => row.id)
}
