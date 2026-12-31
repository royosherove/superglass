import { bodiesTogether, bodyOnStage } from '../../geometry/behindBodies'
import type { Bodies, Body } from '../../geometry/behindBodies'
import { labelBox } from '../../geometry/connectorText'
import { getRoutes } from '../../geometry/routing'
import { isLayerVisible, visibleEdges } from '../../model/layers'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { nameCounts } from './index'
import type { Pt } from './nameRules'
import { drawnBaseY } from './travelling'

/** What a name in the 3D view is held against in one drawing of the stage: the bodies of the shapes, and the words of the connectors; and in a flat picture, the lines of the connectors. */

/** The body of each shape at the height it was last drawn at: a shape that has not turned is not outlined again. */
const outlined = new WeakMap<NodeItem, { base: number; body: Body | null }>()

/** What hides a name that lies: the body of every shape that this drawing shows, where it is drawn at `wallAt`. */
export function hidingBodies(doc: ArchDocument, wallAt: number): Bodies {
  const bodies: Body[] = []
  for (const node of Object.values(doc.nodes)) {
    if (!isLayerVisible(doc, node.layerId) || !nameCounts(node.id) || layerPresence(node.layerId) < GHOST_THRESHOLD) continue
    const base = drawnBaseY(doc, node, wallAt)
    let known = outlined.get(node)
    if (known?.base !== base) outlined.set(node, (known = { base, body: bodyOnStage(node, base) }))
    if (known.body) bodies.push(known.body)
  }
  return bodiesTogether(bodies)
}

/** Where the words of every connector that is drawn are seen, by the box round them: a block that faces the eye. `unit`: the pixels that a unit takes across the screen at a place. */
export function connectorWords(doc: ArchDocument, seen: (at: Vec3) => Pt | null, unit: (x: number, y: number, z: number, at: Pt) => number): Box[] {
  const routes = getRoutes(doc)
  return visibleEdges(doc).flatMap((edge) => {
    const at = routes.get(edge.id)?.labelAt
    const block = at && labelBox(edge.label, at, connectorTextSize(edge, doc.settings))
    const here = block && seen(at)
    if (!here) return []
    const scale = unit(at.x, at.y, at.z, here)
    const [wide, high] = [((block.maxX - block.minX) / 2) * scale, ((block.maxZ - block.minZ) / 2) * scale]
    return [{ x: here.x - wide, y: here.y - high, width: wide * 2, height: high * 2 }]
  })
}

/** A stretch of a connector as it is seen, by the box round it, and the shapes that the connector joins. */
export interface LineSeen extends Box {
  joins: readonly ID[]
}

/** A stretch that lies level or upright on the page is one box; any other is cut into boxes no longer than this, in pixels. */
const PIECE = 8
/** How wide a stretch is taken to be at the least. */
const LINE_WIDE = 2

/** Where the lines of every connector that is drawn are seen. */
export function connectorLines(doc: ArchDocument, seen: (at: Vec3) => Pt | null): LineSeen[] {
  const routes = getRoutes(doc)
  return visibleEdges(doc).flatMap((edge) => {
    const joins = [edge.source.nodeId, edge.target.nodeId]
    const way = (routes.get(edge.id)?.samples ?? []).map(seen)
    return way.slice(1).flatMap((to, at) => {
      const from = way[at]
      if (!from || !to) return []
      const [wide, high] = [to.x - from.x, to.y - from.y]
      const pieces = Math.min(Math.abs(wide), Math.abs(high)) < 1 ? 1 : Math.ceil(Math.max(Math.abs(wide), Math.abs(high)) / PIECE)
      return Array.from({ length: pieces }, (_, piece) => {
        const [x, y] = [from.x + (wide * piece) / pieces, from.y + (high * piece) / pieces]
        const [w, h] = [Math.abs(wide) / pieces, Math.abs(high) / pieces]
        return { x: Math.min(x, x + wide / pieces) - LINE_WIDE / 2, y: Math.min(y, y + high / pieces) - LINE_WIDE / 2, width: w + LINE_WIDE, height: h + LINE_WIDE, joins }
      })
    })
  })
}
