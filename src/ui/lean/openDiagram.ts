import { INSIDE } from '../../factory/words/leanLines'
import { isInsideSubDiagram, openDiagramName, trailOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'

/*
 * THE DIAGRAM THAT IS OPEN INSIDE A SHAPE, as the simple UI (UI-v2) names it. The place line's chip says "Inside
 * Review agent" (./PlaceLine.tsx), and Escape, on the way out, "Out of Review agent." (./letsGo.ts): one name
 * for both, read from the document that is handed in.
 */

/**
 * The name of the shape whose diagram is open, which the trail of open diagrams has. Of a shape that has no name
 * it is the open diagram's own name, without its first word where that is the chip's own (the app's "Inside this
 * shape"), so that the word is said once. Undefined on the whole drawing.
 */
export function openShapeName(doc: ArchDocument): string | undefined {
  const under = trailOf(doc)
  const above = under[under.length - 1]
  if (!isInsideSubDiagram(doc) || above === undefined) return undefined
  const shape = above.nodes[above.viaNodeId]?.label.replace(/\s+/g, ' ').trim()
  if (shape) return shape
  const own = openDiagramName(doc)
  return own.startsWith(`${INSIDE} `) ? own.slice(INSIDE.length + 1) : own
}

/** What the chip says inside a shape's diagram: the word, and that name. Undefined on the whole drawing. */
export function insideWhat(doc: ArchDocument): string | undefined {
  const shape = openShapeName(doc)
  return shape === undefined ? undefined : `${INSIDE} ${shape}`
}
