import { canEnter, subDiagramsOf } from '../../model/diagrams'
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
  /** Someone presents. */
  presenting: boolean
  /** The stage is a reader's: it presents for good, and a pointer at rest is answered on it all the same (../readersStage.ts). */
  readers: boolean
  /** A picture or a clip is being made. */
  exporting: boolean
  /** One diagram is being swapped for another on the stage. */
  swapping: boolean
  /** A drag, a pan or a turn of the view is under way. */
  gesture: boolean
  /** A name is being typed on the stage. */
  typing: boolean
  /** A dialog stands, or the keyboard is in a menu, a list or a popover. The list of commands is a dialog. */
  windowOpen: boolean
  /** A run plays. A run that is paused or has ended does not count. */
  runPlays: boolean
  /** Making a model has failed: none is made from then on. */
  makerBroken: boolean
}

/** True while something else has the stage. Whoever presents has it, but on the stage of a reader, where nobody does anything else. */
const stageTaken = (facts: Facts): boolean =>
  (facts.presenting && !facts.readers) || facts.exporting || facts.swapping || facts.gesture || facts.typing || facts.windowOpen || facts.runPlays

/** Whether the diagram inside a shape that can be entered holds a shape. */
const holdsShapes = (doc: ArchDocument, nodeId: ID): boolean => Object.keys(subDiagramsOf(doc)[doc.nodes[nodeId].explodesTo as ID].nodes).length > 0

/**
 * Whether a pointer at rest on the shape is answered by a small model of the diagram inside it: in the 3D view,
 * with the Select tool, for a mouse or a pen, over a shape that holds a diagram that can be opened from here and
 * is not empty, while nothing else has the stage: nobody presents (the stage of a reader presents for good and
 * answers), no picture or clip is being made, no run plays,
 * no gesture is under way, no name is typed and no dialog, menu or list of commands is open.
 * A selected shape is answered where it is the one selected thing and the pointer has left it and come back:
 * the click that selected it asked for no model. A finger has no rest: touch keeps the mark in the shape's
 * corner as its door.
 */
export function answers(facts: Facts, nodeId: ID): boolean {
  if (facts.viewMode !== '3d' || facts.flat !== 0) return false
  if (facts.tool !== 'select' || facts.film || facts.pointer === 'touch') return false
  if (stageTaken(facts) || facts.makerBroken) return false
  const free = !facts.selected.includes(nodeId) || (facts.alone === nodeId && facts.cameAnew)
  return free && canEnter(facts.doc, nodeId) && holdsShapes(facts.doc, nodeId)
}
