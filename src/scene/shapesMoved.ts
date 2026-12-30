import { dragOfShapes, sameBut } from '../geometry/routing'
import type { ArchDocument, NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { shapeOnStage, withShapesOnStage } from '../store/shapeOnStage'
import { invalidate } from './bridge'
import { endInParts } from './routesInParts'

/** True from the first step of a drag of shapes until its end. */
let held = false

// A shape that a drag only moved is put in its place by a frame and by no render, also where the drag is called
// off or undone: every change of the document asks the stage for a frame. And the routes of a drag that are
// still worked out in parts are those of the document it ended with: another document is routed whole.
useDoc.subscribe((now, before) => {
  if (now.doc === before.doc) return
  invalidate()
  dragOfShapes.forget()
})

/**
 * A drag that moves shapes, each by the same step: the drag of a shape by its body and the arrows and the
 * square of the 3D handle say each step and the end here, and nowhere else.
 *
 * The document is written at every step and stays the one truth. While the drag is held the stage does not
 * render a shape that only moved: it keeps what it made for the shape (`onlyMoved`) and puts its object where
 * the document has it, frame by frame (`asItStands`). Nothing is kept here but that a drag is held.
 */
export const shapesMoved = {
  /**
   * One step of the drag: `write` puts the shapes and the bend points between them at their places, and the
   * router hears that the new drawing is the one before with those shapes moved, so the routes between them
   * move along (`dragOfShapes`). With `fromPhaseOn` the step counts from the phase in hand on (the store's
   * word), and it is always a hand's (the store's word `byHand`): a bar of a Sankey stays where the drag puts
   * it. Its places are those of the stage (`placesOfStage`). The router is told the two drawings as the stage draws them: those are the ones it is asked for.
   */
  step(write: (draft: ArchDocument) => void, fromPhaseOn = false): void {
    const before = useDoc.getState()
    // Before the document changes: whoever hears the change asks `onlyMoved`.
    held = true
    before.apply(write, { fromPhaseOn, byHand: true, placesOfStage: true })
    const { doc } = useDoc.getState()
    if (doc === before.doc) return
    dragOfShapes.step(withShapesOnStage(doc), withShapesOnStage(before.doc))
  },
  /** The drag is over, however it ended. Said before anything of its end asks for a route. */
  end(): void {
    held = false
    endInParts()
  },
  /**
   * True while the drag is held, where `now` is the shape `before` at another place and nothing else of it
   * differs: a shape that was resized, renamed or recoloured in the middle of the drag is rendered as always.
   */
  onlyMoved(before: NodeItem, now: NodeItem): boolean {
    return held && useDoc.getState().inGesture() && sameBut(before, now, 'position')
  },
  /**
   * That shape as the stage draws it now: the document's own, which a drag may have moved since the shape was
   * handed to its component. The shape itself where the document no longer has it.
   */
  asItStands(handed: NodeItem): NodeItem {
    const { doc } = useDoc.getState()
    const now = doc.nodes[handed.id]
    return now ? shapeOnStage(doc, now) : handed
  },
}
