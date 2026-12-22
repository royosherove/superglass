import { canEnter, contentOf, subDiagramsOf } from '../../model/diagrams'
import { homeLoopsOf } from '../../model/homeLoop'
import type { ID, SubDiagram } from '../../model/types'
import { clicksInsideAreAnsweredBy } from '../../scene/clickGoesInside'
import { closeDiagram, openDiagramOf } from '../../scene/diagramTransition'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { ViewMode } from '../../store/uiStore'
import { overTheBound } from './stillBound'
import { routesPastTheBound } from './stillRoutes'

/**
 * The way of a reader into the diagram inside a shape, and out of it: the one place of the still stage that
 * answers a press which goes inside.
 *
 * The drawing is held read only, and the two moves change the place in it alone (`holdReadOnly`). A diagram
 * is never made: a shape that holds none, and a shape that links to a diagram which the drawing does not
 * carry, are passed by, and nothing is asked of anybody. A diagram inside is held to the bounds of the still
 * stage as the top diagram is, before the move: to its counts (./stillBound.ts), then to the search steps of
 * its routes, which are worked out in slices that hand the thread back to the page (./stillRoutes.ts). Past a
 * bound nothing happens. The routes of one diagram are asked at a time: a press that comes meanwhile is passed
 * by. The moves are the app's own (src/scene/diagramTransition.ts).
 */

/**
 * Whether a diagram inside is shown from its start view, as to a person who goes inside on the canvas of the
 * app: only where the block asks no view.
 */
let fromStart = true

/**
 * Has the still stage answer a press on the mark that a shape with a diagram inside wears, from here on.
 * `asked` is the view that the block asks: it holds inside too, so no start view of a diagram inside is taken
 * then, and the diagram is framed in the view that stands.
 */
export function readerGoesInside(asked?: ViewMode): void {
  fromStart = asked === undefined
  clicksInsideAreAnsweredBy((_click, nodeId) => void goInside(nodeId))
}

/** Whether the routes of a diagram inside are being asked. */
let asking = false

/** The diagrams inside whose routes were found past the bound: a press more on their shape is answered from here. */
const pastTheBound = new WeakSet<SubDiagram>()

/**
 * Goes into the diagram inside a shape of the open diagram. Answers whether the stage now shows it.
 *
 * The routes are asked of the diagram as the store will hold it once it is open, with the same shapes and
 * connectors: the stage that draws it then finds them made. The move is made only where the reader still is
 * where they pressed: one who went out while the routes were asked stays where they went.
 */
export async function goInside(nodeId: ID): Promise<boolean> {
  const { doc } = useDoc.getState()
  if (asking || !canEnter(doc, nodeId)) return false
  const inside = subDiagramsOf(doc)[doc.nodes[nodeId].explodesTo as ID]
  if (pastTheBound.has(inside) || overTheBound(inside, homeLoopsOf(inside).length)) return false
  asking = true
  try {
    if (await routesPastTheBound({ ...doc, ...contentOf(inside) })) {
      pastTheBound.add(inside)
      return false
    }
  } finally {
    asking = false
  }
  if (useDoc.getState().doc !== doc) return false
  return openDiagramOf(nodeId, { create: false, fromStart })
}

/**
 * Comes out of the open diagram, one level. The app selects the shape that was left; a reader selects
 * nothing, so the selection is as it was before they went in: none. Answers false at the top diagram.
 */
export async function goOut(): Promise<boolean> {
  const out = await closeDiagram()
  if (out) useUI.getState().clearSelection()
  return out
}
