import type { ArchDocument, NodeItem } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { nameUnderPoint } from '../names'
import type { ScreenPoint } from './marquee'
import { pickName, pickNode } from './pick'
import type { Ray3 } from './pick'
import { stageOrigin } from './stage'

/**
 * Which shape has the end of a line that is let go at a point: the Connector tool, the end of a connector in hand
 * and both ends of a loop ask here, so that a shape is reached by its name as it is pressed by it. `takes` says
 * which shapes the end may go to.
 */

/** The shape whose name is read on a plate at `at`, of those that `takes` says yes to; `moved`: also one that came or moved there because its shape is pointed at or selected. */
function nameAt(doc: ArchDocument, at: ScreenPoint, takes: (node: NodeItem) => boolean, moved: boolean): NodeItem | null {
  const { left, top } = stageOrigin()
  const id = nameUnderPoint({ x: at.x - left, y: at.y - top }, (id, came) => (moved || !came) && !!doc.nodes[id] && takes(doc.nodes[id]))
  return id === null ? null : doc.nodes[id]
}

/**
 * The shape whose name is read on a plate at `at` (client pixels), or null. A plate is drawn over the shapes, so
 * it comes before them. A name that came or moved there because its shape is pointed at or selected takes no end here.
 */
export function namedAt(doc: ArchDocument, at: ScreenPoint, takes: (node: NodeItem) => boolean): NodeItem | null {
  return nameAt(doc, at, takes, false)
}

/**
 * The shape an end goes to at `at`, where `ray` is seen: the one whose name is read on a plate there, else the one
 * under the pointer, else the one whose name lies there under it, else the selected one whose name has moved there, and
 * last the zone behind them all: on its empty ground, on its frame and on its own title a zone takes the end.
 */
export function shapeForEnd(doc: ArchDocument, ray: Ray3, at: ScreenPoint, takes: (node: NodeItem) => boolean): NodeItem | null {
  const named = namedAt(doc, at, takes)
  if (named) return named
  const under = pickNode(doc, ray, takes)
  if (under && under.kind !== 'zone') return under
  const { nodeIds } = useUI.getState().selection
  return pickName(doc, ray, takes) ?? nameAt(doc, at, (node) => nodeIds.includes(node.id) && takes(node), true) ?? under
}
