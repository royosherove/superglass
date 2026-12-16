import type { Box, Size } from '../kit/headDrag'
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

/** The box of a chip of `size` in one corner of `frame`. */
export function boxIn(corner: StageCorner, frame: Box, size: Size): Box {
  const { right, foot } = CORNERS[corner]
  return { x: right ? frame.x + frame.width - size.width : frame.x, y: foot ? frame.y + frame.height - size.height : frame.y, ...size }
}

const meet = (one: Box, other: Box): boolean => one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height

/**
 * Where the chip stands: in the corner `asked`; where it would lie on something that stands there (`taken`), in
 * the next corner round that is free. Where none is free it stands in the corner asked.
 */
export function chipStands(asked: StageCorner, frame: Box, size: Size, taken: readonly Box[]): { corner: StageCorner; box: Box } {
  const from = ROUND.indexOf(asked)
  const inTurn = ROUND.map((_, step) => ROUND[(from + step) % ROUND.length])
  const corner = inTurn.find((one) => !taken.some((other) => meet(boxIn(one, frame, size), other))) ?? asked
  return { corner, box: boxIn(corner, frame, size) }
}
