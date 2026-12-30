import { labelBox } from '../geometry/connectorText'
import { freePlaces } from '../geometry/labelPlaces'
import { exactRoutes } from '../geometry/routing'
import type { RoutedEdge } from '../geometry/routeTypes'
import { measuredAs } from '../look/brandType'
import { footprintBounds } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import { visibleEdges, visibleNodes } from '../model/layers'
import { openLaidApart } from '../model/layersApart'
import { connectorTextSize } from '../model/textSize'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../model/types'
import { bodyOf, shrink, SLACK } from './check'
import type { CheckSteps } from './checkBound'
import { crowdedWords } from './crowdedWords'
import type { Sight } from './crowdedWords'
import { hiddenIn3d } from './hiddenIn3d'
import { PICTURE_SIZE } from './pictureNames'

/**
 * Where the labels of connectors have room, for whoever moves one along its line: clear of the shapes in the flat
 * view, as the check judges it, and clear of the other labels in the flat view and in 3D. Every `view` here is a
 * diagram as the open content of a document, as the file has it.
 */

const solid = ({ kind }: NodeItem): boolean => kind !== 'zone' && kind !== 'text'

const labelAt = (view: ArchDocument, edge: EdgeItem, at: RoutedEdge['labelAt']): Rect2 | null => labelBox(edge.label, at, connectorTextSize(edge, view.settings))

/**
 * The places of one label along its line where it lies on no shape, the best first: those where it is clear of the
 * other labels and of the names under shapes too. Lays every line of the diagram once.
 */
export function roomOnLine(view: ArchDocument, id: ID): number[] {
  const judged = openLaidApart(view)
  return measuredAs(judged, () => {
    const routes = exactRoutes(judged)
    const route = routes.get(id)
    if (!route) return []
    const shapes = visibleNodes(judged).filter(solid)
    const others = visibleEdges(judged).flatMap((edge) => {
      const at = routes.get(edge.id)?.labelAt
      return (edge.id !== id && at && labelAt(judged, edge, at)) || []
    })
    return freePlaces(route, (at) => labelAt(judged, judged.edges[id], at), shapes.map((node) => shrink(footprintBounds(node), SLACK)), [...others, ...shapes.map(bodyOf)])
  })
}

/** A diagram of more connectors keeps its labels where they are: the check tries no other place there either. */
const CONNECTORS_AT_MOST = 400
/** So many pairs of one diagram are taken apart at the most. */
const PAIRS_AT_MOST = 40

/**
 * The places that take labels apart which read as one, in the flat view or in 3D: each was tried with those before
 * it, lays no label on a shape and brings no other two together. A label whose place was set stays, and so does one
 * that `mayMove` does not allow. `aLine` is what laying one line counts as in `steps`; where they are spent the rest stays.
 */
export function labelsApart(view: ArchDocument, mayMove: (edge: EdgeItem) => boolean, aLine: number, steps: CheckSteps): Array<{ connector: ID; labelAlong: number }> {
  const edges = visibleEdges(view)
  const free = (edge: EdgeItem): boolean => edge.labelAlong === undefined && mayMove(edge)
  if (edges.length > CONNECTORS_AT_MOST || edges.filter(({ label }) => label.trim() !== '').length < 2 || !edges.some(free)) return []
  const laid = (lines: number): boolean => steps.count(lines * aLine)
  // From above and in 3D, where the two are not one.
  if (!laid(2 * edges.length)) return []
  const judged = openLaidApart(view)
  const { eye } = hiddenIn3d(view, exactRoutes(view), PICTURE_SIZE)
  const flat: Sight = { view: judged, routes: exactRoutes(judged), eye: null }
  const in3d: Sight | null = eye && { view, routes: exactRoutes(view), eye }
  const bodies = visibleNodes(judged).filter(solid).map((node) => shrink(bodyOf(node), SLACK))
  return measuredAs(view, () => crowdedWords(flat, in3d, bodies, PAIRS_AT_MOST, { mayMove: free, laid })).flatMap(({ cure }) => cure ?? [])
}
