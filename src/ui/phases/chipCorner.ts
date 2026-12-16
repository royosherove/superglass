import type { Box, Point, Size } from '../kit/headDrag'
import { CORNERS } from '../whatIs/corner'
import type { StageCorner } from '../whatIs/corner'

/**
 * THE CORNER OF THE STAGE IN WHICH THE CHIP STANDS while the phases' window is put away (./ChipSeat.tsx): the
 * corners are those of the box the window may stand in (`stageFrame` of ./windowFrame.ts), and every box here is
 * counted from the stage's top left corner, in px.
 */

/** The corner the chip stands in until a person moves it. */
export const FIRST_CORNER: StageCorner = 'bottomRight'

/** The four corners in the order the chip goes round them: clockwise on the screen. */
export const ROUND: readonly StageCorner[] = ['bottomRight', 'bottomLeft', 'topLeft', 'topRight']

/** The corner after `corner`, going round. */
export const nextRound = (corner: StageCorner): StageCorner => ROUND[(ROUND.indexOf(corner) + 1) % ROUND.length]

let standsIn: StageCorner | null = null

/** The chip's seat tells the corner in which the chip stands on the page; null once no chip is drawn. */
export function chipStoodIn(corner: StageCorner | null): void {
  standsIn = corner
}

/** The corner in which the chip stands on the page right now; null while no chip is drawn. */
export const chipCornerNow = (): StageCorner | null => standsIn

/**
 * A press on the chip becomes a drag once the pointer is this far from where it went down: further than a
 * window's head asks (../kit/headDrag.ts), since the chip is taken by its buttons too and a press on a button
 * must stay a press.
 */
export const CHIP_DRAG_BEGINS = 6

/** Whether a pointer that went down on the chip at `from` and is at `to` has begun a drag. */
export const chipDragBegun = (from: Point, to: Point): boolean => Math.hypot(to.x - from.x, to.y - from.y) >= CHIP_DRAG_BEGINS

/** The box of a chip of `size` in one corner of `frame`. */
export function boxIn(corner: StageCorner, frame: Box, size: Size): Box {
  const { right, foot } = CORNERS[corner]
  return { x: right ? frame.x + frame.width - size.width : frame.x, y: foot ? frame.y + frame.height - size.height : frame.y, ...size }
}

const meet = (one: Box, other: Box): boolean => one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height

const free = (corner: StageCorner, frame: Box, size: Size, taken: readonly Box[]): boolean => !taken.some((other) => meet(boxIn(corner, frame, size), other))

/**
 * The corner in which a chip let go at `at` comes to rest: the nearest of the four that is free, by the chip's
 * middle; a tie goes to the corner it came `from`. Where none is free, the nearest of the four.
 */
export function nearestCorner(at: Box, frame: Box, taken: readonly Box[], from: StageCorner): StageCorner {
  const size = { width: at.width, height: at.height }
  const anyFree = ROUND.some((corner) => free(corner, frame, size, taken))
  const far = (corner: StageCorner): number => {
    const there = boxIn(corner, frame, size)
    return Math.hypot(there.x - at.x, there.y - at.y)
  }
  return [from, ...ROUND].filter((corner) => !anyFree || free(corner, frame, size, taken)).reduce((nearest, one) => (far(one) < far(nearest) ? one : nearest))
}

/**
 * Where the chip stands: in the corner `asked`; where it would lie on something that stands there (`taken`), in
 * the next corner round that is free. Where none is free it stands in the corner asked.
 */
export function chipStands(asked: StageCorner, frame: Box, size: Size, taken: readonly Box[]): { corner: StageCorner; box: Box } {
  const from = ROUND.indexOf(asked)
  const inTurn = ROUND.map((_, step) => ROUND[(from + step) % ROUND.length])
  const corner = inTurn.find((one) => free(one, frame, size, taken)) ?? asked
  return { corner, box: boxIn(corner, frame, size) }
}
