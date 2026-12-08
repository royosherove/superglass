import type { ArchDocument, ID } from '../../model/types'
import { graphNow } from '../../ui/inside/graphDoor'
import { rimArrows } from './rimLayout'
import type { RimArrow } from './rimLayout'

/**
 * The rim arrows that are drawn for a document as it stands, worked out once for each document: the stage's
 * component draws them, and the fit is told of the same ones the moment the document changes (`rimBox.ts`).
 * What the app chooses is read from the graph the runtime already holds (`graphDoor.ts`).
 */

const NONE: readonly RimArrow[] = Object.freeze([])

let last: { doc: ArchDocument; factory: boolean; activeLayerId: ID; arrows: readonly RimArrow[] } | null = null

export function drawnRim(doc: ArchDocument, factory: boolean, activeLayerId: ID): readonly RimArrow[] {
  if (!doc.openDiagramId) return NONE
  if (last && last.doc === doc && last.factory === factory && last.activeLayerId === activeLayerId) return last.arrows
  let arrows: readonly RimArrow[] = NONE
  try {
    arrows = rimArrows(doc, { factory, graph: factory ? graphNow() : undefined, activeLayerId })
  } catch {
    // A document the layout cannot read has no rim: the inside is drawn as it always was.
    arrows = NONE
  }
  last = { doc, factory, activeLayerId, arrows }
  return arrows
}
