import { canEnter } from '../../model/diagrams'
import type { ArchDocument, ID } from '../../model/types'
import type { Tool, ViewMode } from '../../store/uiStore'

/** What says whether a small model may stand over a shape. */
export interface Facts {
  doc: ArchDocument
  viewMode: ViewMode
  /** 0 in the 3D look, 1 in the flat one, in between while the view switches (stage/viewState.ts). */
  flat: number
  tool: Tool
  selected: readonly ID[]
  /** A movie plays with the interface hidden: the page is the film. */
  film: boolean
  /** What the last pointer on the stage was: 'mouse', 'pen' or 'touch'. */
  pointer: string
}

/**
 * Whether a pointer at rest on the shape is answered by a small model of the diagram inside it: in the 3D view,
 * with the Select tool, for a mouse or a pen, over a shape that is not selected and holds a diagram that can be
 * opened from here. A finger has no rest: touch keeps the mark in the shape's corner as its door.
 */
export function answers(facts: Facts, nodeId: ID): boolean {
  if (facts.viewMode !== '3d' || facts.flat !== 0) return false
  if (facts.tool !== 'select' || facts.film || facts.pointer === 'touch') return false
  return !facts.selected.includes(nodeId) && canEnter(facts.doc, nodeId)
}
