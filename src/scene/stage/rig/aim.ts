import * as THREE from 'three'
import { getRoutes } from '../../../geometry/routing'
import { visibleEdges } from '../../../model/layers'
import type { ArchDocument, ID } from '../../../model/types'
import { useUI } from '../../../store/uiStore'
import { bridge } from '../../bridge'
import { pickNode } from '../bounds'
import { tabUnderPointer } from '../sheets/tabHit'
import type { RigCamera } from './RigCamera'

/**
 * What a zoom-in is aimed at (docs/ARCHITECTURE.md §4.9, rule 4): "a zoom-in that starts with the pointer over a
 * shape, a connector or a name tab of a solid layer is a closer look at that thing". This finds the layers of
 * whatever is under a client position; zooming in at empty space finds none, and dives.
 */

/** How near the pointer has to be to a connector's line to be "over" it, in CSS pixels. */
const CONNECTOR_REACH = 7

const a = new THREE.Vector3()
const b = new THREE.Vector3()

/** Distance in pixels from a point to a segment, all in client coordinates. */
function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const length = dx * dx + dy * dy
  const t = length > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
}

/** The layers at the two ends of the connector whose drawn line passes under a client position, or null. */
function connectorUnder(
  camera: RigCamera,
  doc: ArchDocument,
  clientX: number,
  clientY: number,
  solid: (layerId: ID) => boolean,
  shown: ReadonlySet<ID> | null,
): ID[] | null {
  const rect = camera.canvas.getBoundingClientRect()
  if (rect.width < 1 || rect.height < 1) return null
  const eye = camera.active
  const routes = getRoutes(doc)
  const x = (v: THREE.Vector3) => rect.left + ((v.x + 1) / 2) * rect.width
  const y = (v: THREE.Vector3) => rect.top + ((1 - v.y) / 2) * rect.height
  for (const edge of visibleEdges(doc)) {
    const from = doc.nodes[edge.source.nodeId]
    const to = doc.nodes[edge.target.nodeId]
    if (!from || !to || !solid(from.layerId) || !solid(to.layerId)) continue
    if (shown && !(shown.has(from.id) && shown.has(to.id))) continue
    const points = routes.get(edge.id)?.points
    if (!points) continue
    for (let i = 1; i < points.length; i++) {
      a.set(points[i - 1].x, points[i - 1].y, points[i - 1].z).project(eye)
      b.set(points[i].x, points[i].y, points[i].z).project(eye)
      // Behind the camera a projection means nothing.
      if (a.z > 1 || b.z > 1) continue
      if (toSegment(clientX, clientY, x(a), y(a), x(b), y(b)) <= CONNECTOR_REACH) return [from.layerId, to.layerId]
    }
  }
  return null
}

/**
 * The layers of what is under a client position: a shape, a connector (both of its ends) or a layer's name tab,
 * on layers that are solid. Empty when the position is over empty space.
 */
export function aimedLayers(
  camera: RigCamera,
  doc: ArchDocument,
  clientX: number,
  clientY: number,
  ghosts: ReadonlySet<ID>,
  shown: ReadonlySet<ID> | null,
): ID[] {
  const out = new Set<ID>()
  const visible = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id))
  const solid = (layerId: ID) => visible.has(layerId) && !ghosts.has(layerId)
  const ray = camera.pointerRay(clientX, clientY)
  const node = ray ? pickNode(doc, ray.origin, ray.direction, ghosts, shown)?.node : undefined
  if (node && solid(node.layerId)) out.add(node.layerId)
  for (const id of connectorUnder(camera, doc, clientX, clientY, solid, shown) ?? []) out.add(id)

  // What the scene itself last found under the pointer: exact silhouettes, and the name tabs.
  const { clientX: px, clientY: py, overStage } = bridge.pointer
  if (overStage && Math.hypot(px - clientX, py - clientY) < 2) {
    const ui = useUI.getState()
    const hovered = ui.hoveredNodeId ? doc.nodes[ui.hoveredNodeId] : undefined
    if (hovered && solid(hovered.layerId)) out.add(hovered.layerId)
    const edge = ui.hoveredEdgeId ? doc.edges[ui.hoveredEdgeId] : undefined
    const from = edge && doc.nodes[edge.source.nodeId]
    const to = edge && doc.nodes[edge.target.nodeId]
    if (from && to && solid(from.layerId) && solid(to.layerId)) {
      out.add(from.layerId)
      out.add(to.layerId)
    }
    const tab = tabUnderPointer()
    if (tab && solid(tab)) out.add(tab)
  }
  return [...out]
}
