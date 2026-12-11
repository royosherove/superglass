import type { Point, ShapeSpec } from '../../builder'
import { fill } from '../../palette'
import { boxed } from '../cast'

/**
 * A thing that stands under the boxes of C4: a message on a queue, a table of a database. It is a plain white
 * box and no shape of a pack, so no icon set turns it into a picture. It is worded as a C4 box is: its name,
 * and under it what it is in square brackets.
 */
export const whiteBox = (name: string, kind: 'Message' | 'Table', at: Point): ShapeSpec => ({
  kind: 'box',
  label: boxed(name, kind),
  size: { width: 200, depth: 80 },
  style: { fill: fill('white') },
  at,
})
