import type { ArchDocument, ID } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { searchSteps } from '../path'
import type { RoutedEdge } from '../routeTypes'
import { getRoutes } from '../routing'
import { lengthInside } from './insideShape'

/** The drawing as a person opens it: written to the text of a file and read again, so that nothing of it was routed before. */
const asOpened = (drawing: ArchDocument): ArchDocument => parseDocument(JSON.parse(serializeDocument(drawing))).doc

/** One routing of a drawing as a person opens it: its routes, the search steps that it took, and the connectors whose route passes through a shape. */
export interface Routing {
  doc: ArchDocument
  routes: Map<ID, RoutedEdge>
  steps: number
  through: Set<ID>
}

/**
 * Routes the drawing once. A route passes through a shape when some of its drawn line lies inside the box of a
 * shape that is neither of its ends and stands on the layer of one of them.
 */
export function routingOf(drawing: ArchDocument): Routing {
  const doc = asOpened(drawing)
  const before = searchSteps()
  const routes = getRoutes(doc)
  const steps = searchSteps() - before
  const shapes = Object.values(doc.nodes)
  const through = Object.values(doc.edges).filter((edge) => {
    const route = routes.get(edge.id)
    const [from, to] = [doc.nodes[edge.source.nodeId], doc.nodes[edge.target.nodeId]]
    return route !== undefined && shapes.some((shape) => shape !== from && shape !== to && (shape.layerId === from.layerId || shape.layerId === to.layerId) && lengthInside(route, shape) > 0)
  })
  return { doc, routes, steps, through: new Set(through.map((edge) => edge.id)) }
}
