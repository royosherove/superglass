import { INSIDE } from '../../factory/words/leanLines'
import { openShapeNameAfter } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { shapeThere } from '../inside/shapeThere'

/*
 * THE DIAGRAM THAT IS OPEN INSIDE A SHAPE, as the simple UI (UI-v2) names it. The place line's chip says "Inside
 * Review agent" (./PlaceLine.tsx), and Escape, on the way out, "Out of Review agent." (./letsGo.ts): one name
 * for both, read from the document that is handed in, as the phase in hand has the shape.
 */

/**
 * The name of the shape whose diagram is open, which the trail of open diagrams has. Of a shape that has no name
 * it is the open diagram's own name, without its first word where that is the chip's own (the app's "Inside this
 * shape"), so that the word is said once. Undefined on the whole drawing.
 */
export function openShapeName(doc: ArchDocument): string | undefined {
  return openShapeNameAfter(doc, INSIDE, (shape) => shapeThere(doc, shape))
}

/** What the chip says inside a shape's diagram: the word, and that name. Undefined on the whole drawing. */
export function insideWhat(doc: ArchDocument): string | undefined {
  const shape = openShapeName(doc)
  return shape === undefined ? undefined : `${INSIDE} ${shape}`
}
