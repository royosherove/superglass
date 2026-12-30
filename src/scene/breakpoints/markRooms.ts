import type { Vector3 } from 'three'
import { isLayerVisible } from '../../model/layers'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { breakpointsHere } from '../../store/runDebug'
import { isNodeShown } from '../../store/selectors'
import type { UIState } from '../../store/uiStore'
import type { Box } from '../factory/plateLayout'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { nodeUnderFloor } from '../stage/sheets/floorView'
import { markFoot, markRoom } from './breakRules'

/**
 * Which shapes wear the sign of a breakpoint in a drawing, and the rooms those signs take on the page: ONE
 * reckoning for the two that ask. The marks' own frame draws a sign for each shape of `signsDrawn`
 * (./BreakMarks.tsx); the readable names keep off each room of `markRooms` (scene/names/ShapeNames.tsx),
 * which they ask in the drawing they lay out, with that drawing's camera: the marks' book of boxes is a
 * drawing old while the view moves. Nothing of the sign's picture or of the page is read here, so the names
 * load neither.
 */

/** True where something is printed at a shape: its layer shows and is no ghost, the shape is on the stage, and no solid sheet hides it. */
export function shapeIsDrawn(doc: ArchDocument, node: NodeItem): boolean {
  return isLayerVisible(doc, node.layerId) && isNodeShown(node.id) && layerPresence(node.layerId) >= GHOST_THRESHOLD && !nodeUnderFloor(doc, node)
}

const NO_SIGNS: readonly NodeItem[] = []

/**
 * The shapes whose sign is drawn in this drawing: every shape of the open diagram that has a breakpoint and
 * is drawn itself. None while a picture or a film is made (the sign is the editor's), and none during the
 * passage into or out of a diagram inside a shape.
 */
export function signsDrawn(doc: ArchDocument, ui: Pick<UIState, 'exporting' | 'diagramTransition'>): readonly NodeItem[] {
  if (ui.exporting || ui.diagramTransition !== null) return NO_SIGNS
  const signs: NodeItem[] = []
  for (const id of breakpointsHere(doc)) {
    const node = doc.nodes[id]
    if (node && shapeIsDrawn(doc, node)) signs.push(node)
  }
  return signs
}

/**
 * The room of every sign that is drawn, in pixels of the stage, with the shape its sign is set on (the name of
 * that shape takes its turn first among the names: scene/names/nameRules.ts). `see` is the caller's own way of seeing a
 * point of the diagram on the page (it may change the point it is given; null behind the eye: no room).
 */
export function markRooms(doc: ArchDocument, ui: Pick<UIState, 'exporting' | 'diagramTransition'>, see: (foot: Vector3) => { x: number; y: number } | null): Array<Box & { shape: ID }> {
  const rooms: Array<Box & { shape: ID }> = []
  for (const node of signsDrawn(doc, ui)) {
    const foot = see(markFoot(doc, node))
    if (foot) rooms.push({ ...markRoom(foot), shape: node.id })
  }
  return rooms
}
