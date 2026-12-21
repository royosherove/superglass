import { useSyncExternalStore } from 'react'
import { useOfficialArt } from '../../art/official/useOfficialArt'
import { dragOfShapes, lineToPoint, picturesCount, routesRisen, routeToPoint } from '../../geometry/routing'
import type { RoutedEdge } from '../../geometry/routeTypes'
import type { ArchDocument, EdgeItem, ID, Vec3 } from '../../model/types'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { onShapesInHand, shapesInHand } from '../layerMotion/motion'
import { useHandleState } from './handleStore'
import type { EndPreview, HandleState } from './handleStore'

/**
 * The routes as they are drawn now (docs/ARCHITECTURE.md 4.14): the document's, and while a person carries a
 * connector's end over nothing it can attach to, that one connector's route to the pointer in their place. The
 * document keeps the connector as it was meanwhile (edgeDrags.ts), so a person sees ONE line, the connector
 * itself in its own routing, and nothing of the line it was. Where the router has no route to the pointer (the
 * pointer over the shape at the connector's other end; the end's sheet seen edge-on) the connector is a plain
 * line from the end that stays to the pointer: the line as it was comes back only when the carry ends.
 *
 * AND WHILE A HAND CARRIES A SHAPE UP OR DOWN THE STACK (scene/layerCarry) its connectors go with it: the
 * document's own routes, their heights raised with the shape as the last frame drew it (`routesRisen`: no router
 * runs in a frame), from the first lean until the shape is drawn at rest.
 *
 * THE DOCUMENT's ROUTES ARE THOSE OF ITS SHAPES AS THE STAGE DRAWS THEM (store/shapeOnStage.ts): while a phase
 * is shown from which a shape is another shape, its connectors end on that shape's outline and go round it, as
 * an export of the phase draws them.
 *
 * AND THEY END ON THE PICTURES THAT ARE DRAWN: a set of pictures may come after a drawing in it was first
 * drawn, and a shape then has another outline under the same document; the routes are asked of the router
 * again for each count of the pictures (`picturesCount`), and it answers the same Map while no picture of
 * the drawing is another.
 *
 * THE ONE RULE: whatever is DRAWN on or along a connector asks here, so that it travels with the line: the line
 * with its arrowheads and text (EdgesView), its handles (EdgeHandles), its tags, the work and the data flow on
 * it, a callout, the end marks and the card of a wait on a connector. Whatever picks, frames or edits asks the
 * router (`getRoutes`): it works on the document. carried.list.test.ts holds the list by name.
 */

const NO_ROUTES: ReadonlyMap<ID, RoutedEdge> = new Map()

/** A carried end that is over nothing it can attach to: the pointer has it and no shape does. */
type InTheAir = EndPreview & { point: Vec3 }

function endInTheAir({ endPreview }: HandleState): InTheAir | null {
  return endPreview?.point && endPreview.nodeId === null ? (endPreview as InTheAir) : null
}

/** What is drawn: every connector's route, and the connector whose line a shape hides (null: none). */
interface Drawn {
  routes: ReadonlyMap<ID, RoutedEdge>
  underShape: ID | null
}

/** The connector drawn to the pointer that has its end: by the router's route where it has one, else as a plain line. */
function toPointer(doc: ArchDocument, edge: EdgeItem, carried: InTheAir): { route: RoutedEdge; plain: boolean } | null {
  const routed = carried.onSheet ? routeToPoint(doc, edge, carried.end, carried.point) : null
  const route = routed ?? lineToPoint(doc, edge, carried.end, carried.point)
  return route && { route, plain: !routed }
}

/** How far over its place each shape of a hand is drawn (`shapesInHand` of scene/layerMotion/motion.ts); null: none is. */
type Rises = ReadonlyMap<ID, number> | null

/**
 * The router's routes, raised with the shapes a hand carries, and with the connector whose end is in the air
 * drawn to the pointer in place of its own.
 */
function drawnWith(doc: ArchDocument, carried: InTheAir | null, rises: Rises): Drawn {
  try {
    const routes = rises ? routesRisen(doc, rises) : dragOfShapes.drawn(doc)
    const edge = carried ? doc.edges[carried.edgeId] : undefined
    const drawn = carried && edge ? toPointer(doc, edge, carried) : null
    if (!carried || !drawn) return { routes, underShape: null }
    // On its own sheet the router has no route only where the pointer is over the shape at the connector's other end.
    return { routes: new Map(routes).set(drawn.route.id, drawn.route), underShape: drawn.plain && carried.onSheet ? drawn.route.id : null }
  } catch {
    // A drawing that cannot be routed has no line for anything to be drawn on or along.
    return { routes: NO_ROUTES, underShape: null }
  }
}

/**
 * What was last answered, and for what: the same document, the same end in the air, the same shapes in hand and
 * the same count of the pictures are the same routes, until a drag of shapes ends: its last document then has its routes worked out anew, after a
 * drag of many shapes a part at a time (`dragOfShapes.drawn`), and each part is another answer.
 */
let last: ({ doc: ArchDocument; carried: InTheAir | null; rises: Rises; dragsEnded: number; pictures: number } & Drawn) | null = null

function drawnNow(asked: ArchDocument): Drawn {
  // A connector ends on its shapes, and goes round them, as the stage draws them.
  const doc = withShapesOnStage(asked)
  const carried = endInTheAir(useHandleState.getState())
  const rises = shapesInHand()
  const dragsEnded = dragOfShapes.ended()
  const pictures = picturesCount()
  if (last?.doc !== doc || last.carried !== carried || last.rises !== rises || last.dragsEnded !== dragsEnded || last.pictures !== pictures) {
    last = { doc, carried, rises, dragsEnded, pictures, ...drawnWith(doc, carried, rises) }
  }
  return last
}

/**
 * The route of every connector as it is drawn: `getRoutes(doc)` itself unless an end is in the air or a hand
 * carries a shape; then a copy with that one connector drawn to the pointer, or with the carried shapes'
 * connectors raised with them, the same copy for as long as the document, the pointer and the shapes are where
 * they were. An empty map for a drawing that cannot be routed.
 */
export function drawnRoutes(doc: ArchDocument): ReadonlyMap<ID, RoutedEdge> {
  return drawnNow(doc).routes
}

/**
 * True while that connector's carried end is over the shape at its other end: its plain line then lies under
 * that shape, as every line does, and a person would see two handles and no line between them. Whoever draws
 * its handles draws the line once more, over the shape (EdgeHandles).
 */
export function lineUnderShape(doc: ArchDocument, edgeId: ID): boolean {
  return drawnNow(doc).underShape === edgeId
}

/**
 * `drawnRoutes` for a component: it is drawn again whenever an end in the air moves, lands or is put down,
 * whenever a frame has drawn a shape in hand elsewhere, whenever a press on a phase makes a shape another,
 * when a drag of shapes ends, after a drag of many shapes once for each part of its routes, and whenever a
 * picture comes that a shape may be drawn with.
 */
export function useDrawnRoutes(doc: ArchDocument): ReadonlyMap<ID, RoutedEdge> {
  useHandleState(endInTheAir)
  useSyncExternalStore(onShapesInHand, shapesInHand)
  useSyncExternalStore(dragOfShapes.onEnd, dragOfShapes.ended)
  useUI(() => withShapesOnStage(doc))
  useOfficialArt()
  return drawnRoutes(doc)
}
