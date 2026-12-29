import type { ArchDocument, ID } from '../../model/types'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { graphNow } from '../../ui/inside/graphDoor'
import { shapeThere } from '../../ui/inside/shapeThere'
import { rimArrows } from './rimLayout'
import type { RimArrow } from './rimLayout'

/**
 * The rim arrows that are drawn for a document as it stands, worked out once for each document and for each phase
 * and step of a story that draws its shapes otherwise (an arrow says the names that the stage draws): the stage's
 * component draws them, and the fit is told of the same ones the moment the document changes (`rimBox.ts`).
 * What the app chooses is read from the graph the runtime already holds (`graphDoor.ts`).
 */

const NONE: readonly RimArrow[] = Object.freeze([])

let last: { doc: ArchDocument; onStage: ArchDocument; phase: ID | null; factory: boolean; activeLayerId: ID; arrows: readonly RimArrow[] } | null = null

export function drawnRim(doc: ArchDocument, factory: boolean, activeLayerId: ID): readonly RimArrow[] {
  if (!doc.openDiagramId) return NONE
  const onStage = withShapesOnStage(doc)
  // The diagram above may name a shape otherwise in this phase where no shape of the open one differs.
  const phase = useUI.getState().phaseHolds?.phase ?? null
  if (last && last.doc === doc && last.onStage === onStage && last.phase === phase && last.factory === factory && last.activeLayerId === activeLayerId) return last.arrows
  let arrows: readonly RimArrow[] = NONE
  try {
    arrows = rimArrows(doc, { factory, graph: factory ? graphNow() : undefined, activeLayerId, as: shapeThere })
  } catch {
    // A document the layout cannot read has no rim: the inside is drawn as it always was.
    arrows = NONE
  }
  last = { doc, onStage, phase, factory, activeLayerId, arrows }
  return arrows
}
