import { subDiagramsOf, trailOf } from '../../model/diagrams'
import type { ArchDocument, ID, NodeItem, SubDiagram } from '../../model/types'

/** A copy that a person has before them: the diagram inside a shape that the copy begins with. */
export interface CopyInHand {
  /** The id that the copy has in this drawing. */
  id: ID
  /** The id of the original in the workspace. */
  of: string
  /** The person has a diagram further in of it before them, and not the one that it begins with. */
  part: boolean
}

/** The copy that a diagram begins or is a part of, looked for in it and in the diagrams that were opened on the way here. */
function copyOf(doc: ArchDocument, diagram: SubDiagram | undefined): CopyInHand | null {
  if (diagram?.copyOf !== undefined) return { id: diagram.id, of: diagram.copyOf, part: false }
  if (diagram?.copyLevel === undefined) return null
  const subs = subDiagramsOf(doc)
  const way = [doc.openDiagramId, ...trailOf(doc).map((frame) => frame.diagramId).reverse()]
  const outer = way.map((id) => (id ? subs[id] : undefined)).find((one) => one?.copyOf !== undefined)
  return outer?.copyOf === undefined ? null : { id: outer.id, of: outer.copyOf, part: true }
}

/** The copy inside a shape of the open diagram. */
export const copyInside = (doc: ArchDocument, shape: NodeItem | null | undefined): CopyInHand | null => copyOf(doc, shape?.explodesTo ? subDiagramsOf(doc)[shape.explodesTo] : undefined)

/** The copy that the open diagram is, or is a part of. */
export const copyOnStage = (doc: ArchDocument): CopyInHand | null => copyOf(doc, doc.openDiagramId ? subDiagramsOf(doc)[doc.openDiagramId] : undefined)

/** The copy that a command means: the one inside the shape in hand, else the one on the stage. */
export const copyInHand = (doc: ArchDocument, shape: NodeItem | null): CopyInHand | null => copyInside(doc, shape) ?? copyOnStage(doc)
