import { shapeAsOf } from '../../model/phases'
import type { ArchDocument, NodeItem } from '../../model/types'
import { shapeOnStage, useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'

/**
 * A shape of any diagram of the document as the stage draws it, or will draw it once a person goes to its
 * diagram, for its name and its picture. A shape of the open diagram is the one on the stage now
 * (`shapeOnStage`). One of the diagram above or of a diagram inside a shape is as the phase in hand has it: a
 * person who goes there keeps the phase, and a step of a told story gives names to the open diagram alone.
 */
export function shapeThere(doc: ArchDocument, shape: NodeItem): NodeItem {
  return doc.nodes[shape.id] === shape ? shapeOnStage(doc, shape) : shapeAsOf(doc, shape, useUI.getState().phaseHolds?.phase ?? null)
}

/** For a component that asks `shapeThere`: it is drawn again when a phase or a step of a story draws a shape otherwise. */
export function useShapesThere(): void {
  useDocWithShapesOnStage()
  // A shape of another diagram may differ in this phase where none of the open one does.
  useUI((ui) => ui.phaseHolds?.phase)
}
