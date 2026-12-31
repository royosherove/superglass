import { bodiesTogether, bodyOnStage } from '../../geometry/behindBodies'
import type { Bodies, Body } from '../../geometry/behindBodies'
import { labelBox } from '../../geometry/connectorText'
import { getRoutes } from '../../geometry/routing'
import { isLayerVisible, visibleEdges } from '../../model/layers'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument, NodeItem, Vec3 } from '../../model/types'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { nameCounts } from './index'
import type { Pt } from './nameRules'
import { drawnBaseY } from './travelling'

/** What a name that a shape may hide is held against in one drawing of the stage: the bodies of the shapes, and the words that stay where they are. */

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

/** Where the words of every connector that is drawn are seen, by their corners: a block that faces the eye. `unit`: the pixels that a unit takes across the screen at a place. */
export function connectorWords(doc: ArchDocument, seen: (at: Vec3) => Pt | null, unit: (x: number, y: number, z: number, at: Pt) => number): Pt[][] {
  const routes = getRoutes(doc)
  return visibleEdges(doc).flatMap((edge) => {
    const at = routes.get(edge.id)?.labelAt
    const block = at && labelBox(edge.label, at, connectorTextSize(edge, doc.settings))
    const here = block && seen(at)
    if (!here) return []
    const scale = unit(at.x, at.y, at.z, here)
    const [wide, high] = [((block.maxX - block.minX) / 2) * scale, ((block.maxZ - block.minZ) / 2) * scale]
    return [[{ x: here.x - wide, y: here.y - high }, { x: here.x + wide, y: here.y - high }, { x: here.x + wide, y: here.y + high }, { x: here.x - wide, y: here.y + high }]]
  })
}
