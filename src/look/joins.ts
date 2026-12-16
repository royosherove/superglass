import type { NodeItem } from '../model/types'
import { shapeIntoLook } from './palette'
import type { LookOf } from './palette'

/**
 * A new shape comes in the look of its drawing. Whatever makes a new shape (a press, a key, an operation, a wrap,
 * a block, a fix) makes it as it does with no look and hands it here before it lays it into the drawing: the
 * shape then is what the look laid on the whole drawing leaves of it, and "As drawn" gives it back as it was made.
 * A colour that it was made in and that a look writes is kept beside itself: it comes back as it was given.
 *
 * A copy does not pass here: it is as its original, with what is kept beside it.
 *
 * @returns the very shape where the drawing is in no look
 */
export function joinsLook(node: NodeItem, drawing: LookOf): NodeItem {
  return drawing.palette === undefined ? node : shapeIntoLook(node, drawing)
}
