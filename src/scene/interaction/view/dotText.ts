import type { Camera } from 'three'
import { getRoutes } from '../../../geometry/routing'
import type { ArchDocument, EdgeItem, ID, Vec3 } from '../../../model/types'
import type { Ray3 } from '../../handles/axisMath'
import { overLabel } from '../../handles/labelDrag'
import { sightLine } from '../../handles/screenSpace'
import { DOT_RADIUS_PX } from '../dots'
import { edgeReacts } from '../reach'

/**
 * A shape's connection dots and the texts of connectors: what a person sees on top takes the press.
 *
 * A dot stands 14 px outside the middle of a side, which is where a connector that leaves that side runs. On a
 * connector so short on the screen that its text stands there too, the dot was drawn over the text and took the
 * press meant for it: a click on the text, straight after the pointer was on the shape, added a shape nobody
 * asked for. Two rules keep a dot off a text. Both are asked of every connector's text that is there for the
 * pointer (reach.ts), by the dot's drawing and by its hit test alike (ConnectionDots.tsx):
 *
 *   1. A dot that would be drawn over the MIDDLE of a text is not offered: it is not drawn and takes no press
 *      (`dotOnText`). There the dot would hide the text itself; the text is what is seen, and a press on it is
 *      the text's. The shape's other dots stay, and this one is back as soon as the view is near enough for
 *      the text's middle to stand clear of it. For the text of one of the shape's OWN connectors the dot gives
 *      way from as far as it reaches (`DotOf`): that is the connector so short that its text stands where the
 *      dot does, and the pointer goes from the shape straight to that text.
 *   2. Over a text's plate a dot is grabbed only on what is drawn of it (`textUnder`, `DOT_TIGHT_PX`): its
 *      extra reach is all off the plate. It is the rule a handle follows over the shape it belongs to
 *      (handles/crowding.ts), and a bend point over its connector's text (handles/labelDrag.ts).
 *
 * So a dot that only touches a text's plate, or is drawn over the plate's rim, stays (an ordinary connector
 * with an ordinary text keeps its shapes' four dots): the dot is what is seen there and takes the press on its
 * own disc, and the plate beside it is the text's. Where no text is near, a dot is drawn and grabbed as ever.
 */

/** A camera as these rules need it: the way it is turned (handles/labelDrag.ts asks the same of it). */
export interface Turned {
  quaternion: { x: number; y: number; z: number; w: number }
}

/**
 * The shape a dot belongs to, and how far from its middle the dot takes a press where nothing else is, in world
 * units (its reach): the texts of that shape's own connectors keep the dot away from that far.
 */
export interface DotOf {
  nodeId: ID
  reach: number
}

/** Tells whether a connector is there for the pointer (reach.ts `edgeReacts`). */
type Reacts = (doc: ArchDocument, edge: EdgeItem) => boolean

/** Over a text's plate a dot is grabbed this close to its middle, in pixels: what is drawn of it and one more. */
export const DOT_TIGHT_PX = DOT_RADIUS_PX + 1

/** True when `test` holds for the text of some connector that has one, is routed and is there for the pointer. */
function someText(doc: ArchDocument, reacts: Reacts, test: (edge: EdgeItem, labelAt: Vec3) => boolean): boolean {
  let routes: ReturnType<typeof getRoutes> | null = null
  for (const id in doc.edges) {
    const edge = doc.edges[id]
    if (edge.label.trim() === '' || !reacts(doc, edge)) continue
    routes ??= getRoutes(doc)
    const route = routes.get(id)
    if (route && route.points.length >= 2 && test(edge, route.labelAt)) return true
  }
  return false
}

/**
 * True where a dot would be drawn over the middle of a connector's text: the dot's middle is at `centre`, it is
 * drawn `radius` world units out from there (its disc and the ring round it), and the middle of some text is
 * seen within that of the dot's middle.
 *
 * The two are compared as `camera` sees them, across its line of sight through the dot's middle: a dot stands
 * at the height of its shape's top face and a text on its line, so in the 3D view the one may be seen on the
 * other although they are apart in the drawing.
 *
 * With `of` (the dot's own shape) the text of a connector that ends on that shape counts from as far as the dot
 * reaches: on a connector so short on the screen that the app's own place for its text is within the dot's
 * reach, a press on any part of that text is the text's.
 */
export function dotOnText(
  doc: ArchDocument,
  centre: Vec3,
  radius: number,
  camera: Camera,
  of?: DotOf,
  reacts: Reacts = edgeReacts,
): boolean {
  // Kept as numbers: `sightLine` hands out one vector that it uses again.
  const { x, y, z } = sightLine(camera, centre)
  return someText(doc, reacts, (edge, labelAt) => {
    const dx = labelAt.x - centre.x
    const dy = labelAt.y - centre.y
    const dz = labelAt.z - centre.z
    const along = dx * x + dy * y + dz * z
    const own = of !== undefined && (edge.source.nodeId === of.nodeId || edge.target.nodeId === of.nodeId)
    const within = own ? Math.max(radius, of.reach) : radius
    return dx * dx + dy * dy + dz * dz - along * along <= within * within
  })
}

/** True where a pointer ray passes over the plate of a connector's text, as a press on that connector is asked. */
export function textUnder(doc: ArchDocument, ray: Ray3, camera: Turned, reacts: Reacts = edgeReacts): boolean {
  return someText(doc, reacts, (edge, labelAt) => overLabel(edge, labelAt, ray, camera))
}
