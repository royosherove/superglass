/**
 * HOW A WINDOW IS MOVED BY ITS HEAD, as sums alone: no page, no window of the app, no store. The kit's
 * `FloatWindow` reads every figure of a move from here (a pointer's drag, the arrow keys, the drop that goes
 * home), so each window that moves keeps the same manners.
 *
 * Every point and box is in pixels, counted from ONE corner that the window's user names (a stage's top left).
 */

export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export interface Box extends Point, Size {}

/** A press becomes a drag once the pointer is this far from where it went down: nearer, it stays a press (or half a double press). */
export const DRAG_BEGINS = 4

/** A window let go this near its first place stands at its first place again. */
export const SNAPS_HOME = 12

/** How far an arrow key moves a window, and how far with Shift. */
export const STEP = 16
export const LONG_STEP = 64

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

/** Whether a pointer that went down at `from` and is at `to` has begun a drag. */
export function dragBegun(from: Point, to: Point): boolean {
  return distance(from, to) >= DRAG_BEGINS
}

/** Where a window that stood at `stood` is asked to, by a pointer that went from `from` to `to`: it follows the pointer's whole way. */
export function draggedTo(stood: Point, from: Point, to: Point): Point {
  return { x: stood.x + to.x - from.x, y: stood.y + to.y - from.y }
}

/** One run of `clampInto`: the least move that brings a thing `long` inside `room` from `from`; where it is longer, its start wins. */
function along(at: number, long: number, from: number, room: number): number {
  return Math.max(from, Math.min(at, from + room - long))
}

/**
 * Where a window of this size stands when it is asked to `at` and must stay inside `within`: moved the least.
 * WHERE THE WINDOW IS LARGER THAN `within`, ITS TOP AND ITS LEFT WIN: the head, which a person takes it by, stays in sight.
 */
export function clampInto(at: Point, size: Size, within: Box): Point {
  return { x: along(at.x, size.width, within.x, within.width), y: along(at.y, size.height, within.y, within.height) }
}

/** A box made smaller by `by` on each of its four sides (never less than nothing): the air a window keeps from an edge. */
export function shrunk(box: Box, by: number): Box {
  return { x: box.x + by, y: box.y + by, width: Math.max(box.width - 2 * by, 0), height: Math.max(box.height - 2 * by, 0) }
}

/**
 * What a move ends as: the place in whole pixels, or NULL FOR THE FIRST PLACE where the window was let go within
 * `SNAPS_HOME` of it (`home`: where the first place is; null where nobody knows).
 */
export function settled(at: Point, home: Point | null): Point | null {
  if (home && distance(at, home) <= SNAPS_HOME) return null
  return { x: Math.round(at.x), y: Math.round(at.y) }
}

const ARROWS: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }

/** The way one press of a key moves a window: an arrow by `STEP`, with Shift (`far`) by `LONG_STEP`. Null for every other key. */
export function stepOf(key: string, far: boolean): Point | null {
  const way = ARROWS[key]
  const by = far ? LONG_STEP : STEP
  return way ? { x: way.x * by, y: way.y * by } : null
}
