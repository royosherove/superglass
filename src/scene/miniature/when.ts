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
  /** The one selected thing, where that is a shape. */
  alone: ID | null
  /** The pointer came onto the shape under it after the last press: it left a shape it selected and came back. */
  cameAnew: boolean
  /** A movie plays with the interface hidden: the page is the film. */
  film: boolean
  /** What the last pointer on the stage was: 'mouse', 'pen' or 'touch'. */
  pointer: string
}

/**
 * Whether a pointer at rest on the shape is answered by a small model of the diagram inside it: in the 3D view,
 * with the Select tool, for a mouse or a pen, over a shape that holds a diagram that can be opened from here.
 * A selected shape is answered where it is the one selected thing and the pointer has left it and come back:
 * the click that selected it asked for no model. A finger has no rest: touch keeps the mark in the shape's
 * corner as its door.
 */
export function answers(facts: Facts, nodeId: ID): boolean {
  if (facts.viewMode !== '3d' || facts.flat !== 0) return false
  if (facts.tool !== 'select' || facts.film || facts.pointer === 'touch') return false
  const free = !facts.selected.includes(nodeId) || (facts.alone === nodeId && facts.cameAnew)
  return free && canEnter(facts.doc, nodeId)
}
