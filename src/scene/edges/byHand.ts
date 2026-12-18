import { byHand, freehandLoad, freehandPlan, mostPieces } from '../../freehand/on'
import type { ArchDocument, ID } from '../../model/types'

/** How often the line of a connector is drawn by hand in a drawing: not at all (the exact line), once or twice. */
export type LinePasses = 0 | 1 | 2

/** How often the line of every connector of a drawing is drawn by hand (src/freehand/on.ts says so). */
export function linePasses(doc: Pick<ArchDocument, 'settings' | 'nodes' | 'edges'>): LinePasses {
  const plan = freehandPlan(doc.settings, freehandLoad(doc))
  return plan !== null && byHand(plan, 'connector') ? plan.passes : 0
}

/** Whether the arrowheads of a drawing are drawn by hand: two strokes of the line where there was a solid head. */
export function headsByHand(doc: Pick<ArchDocument, 'settings' | 'nodes' | 'edges'>): boolean {
  return byHand(freehandPlan(doc.settings, freehandLoad(doc)), 'head')
}

/** The most pieces that the pen cuts the line of that connector of a drawing into (src/freehand/on.ts says so); nought for a connector that is not there. */
export function linePieces(doc: Pick<ArchDocument, 'nodes' | 'edges'>, id: ID): number {
  const connector = Object.hasOwn(doc.edges, id) ? doc.edges[id] : undefined
  return connector ? mostPieces(connector, doc.nodes) : 0
}
