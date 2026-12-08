import { footprintCorners, nodeBaseY, rotateLocal } from '../../model/geometry'
import type { ArchDocument, ID, NodeItem, Vec2, Vec3 } from '../../model/types'
import { nameRoom } from '../nodes/labelLayout'
import { standingHeight } from './footprint'
import type { ScreenPoint } from './marquee'

/**
 * Bringing a shape that was just added into view by sliding the view over the ground.
 *
 * Through a lens (the 3D view in perspective) a pan by screen pixels is a move in the plane of the screen: a
 * pan down the screen lowers the camera. A few shapes added in a row, each revealed that way, and the camera has
 * sunk to the sheet and the shapes fill the stage. So here the camera slides along the ground instead: it keeps
 * its height, its distance and its angle, and the picture of the diagram only moves.
 *
 * This file is the arithmetic, free of the scene so it can be tested: it is given how to project a world point
 * and how to find the point of a plane under a screen position, and answers how far the camera has to slide.
 */

export interface Bounds {
  left: number
  right: number
  top: number
  bottom: number
}

export interface RevealView {
  /** Where a world point is drawn, in client pixels; null when it is behind the camera or the scene is not ready. */
  project: (p: Vec3) => ScreenPoint | null
  /** The point of the horizontal plane y = planeY under a screen position; null when the sight line misses it. */
  onPlane: (at: ScreenPoint, planeY: number) => Vec3 | null
  /** The room the shapes must end up in (the stage, less a margin), in client pixels. */
  room: Bounds
}

/** How many times the slide is refined: through a lens the same slide moves near and far things differently. */
const ROUNDS = 6

/**
 * The corners of what a shape takes up: its footprint, as tall as it stands, and the name written under it
 * (that is where its text field opens, and a name being typed out of sight is no use).
 */
function boxCorners(doc: ArchDocument, node: NodeItem): Vec3[] {
  const base = nodeBaseY(doc, node)
  const top = base + Math.max(standingHeight(node), 0)
  const corners: Vec3[] = []
  for (const c of footprintCorners(node)) {
    corners.push({ x: c.x, y: base, z: c.z })
    if (top > base) corners.push({ x: c.x, y: top, z: c.z })
  }
  const name = nameRoom(node)
  if (name) {
    for (const x of [-name.halfWidth, name.halfWidth]) {
      const turned = rotateLocal(node, x, name.bottom)
      corners.push({ x: node.position.x + turned.x, y: base, z: node.position.z + turned.z })
    }
  }
  return corners
}

/** Where the corners are drawn once the camera has slid by `slide`; null when one of them cannot be drawn. */
function boundsAfter(view: RevealView, corners: readonly Vec3[], slide: Vec2): Bounds | null {
  const bounds: Bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  for (const c of corners) {
    // The camera sliding one way shows what the diagram sliding the other way would.
    const p = view.project({ x: c.x - slide.x, y: c.y, z: c.z - slide.z })
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null
    bounds.left = Math.min(bounds.left, p.x)
    bounds.right = Math.max(bounds.right, p.x)
    bounds.top = Math.min(bounds.top, p.y)
    bounds.bottom = Math.max(bounds.bottom, p.y)
  }
  return bounds.left === Infinity ? null : bounds
}

/** How far a box has to travel on screen to be inside the room; its leading edge wins when it cannot all fit. */
function travel(box: Bounds, room: Bounds): { dx: number; dy: number } {
  let dx = 0
  let dy = 0
  if (box.left < room.left) dx = room.left - box.left
  else if (box.right > room.right) dx = Math.max(room.right - box.right, room.left - box.left)
  if (box.top < room.top) dy = room.top - box.top
  else if (box.bottom > room.bottom) dy = Math.max(room.bottom - box.bottom, room.top - box.top)
  return { dx, dy }
}

/**
 * How far the camera has to slide over the ground (world x and z) for the shapes to be drawn inside the room:
 * just far enough, and not at all when they already are. Null when that cannot be worked out.
 *
 * `beside` is a shape known to be in view (the one a new shape was added next to). When the shapes themselves
 * cannot be drawn from where the camera is (they are behind it, as a shape added towards a low camera can be),
 * the slide starts from the one that puts them where `beside` is now.
 */
export function slideToReveal(doc: ArchDocument, view: RevealView, nodeIds: readonly ID[], beside?: ID): Vec2 | null {
  const nodes = nodeIds.map((id) => doc.nodes[id]).filter((n): n is NodeItem => !!n)
  if (nodes.length === 0) return null
  const corners = nodes.flatMap((n) => boxCorners(doc, n))
  const planeY = nodeBaseY(doc, nodes[0])

  let slide: Vec2 = { x: 0, z: 0 }
  let box = boundsAfter(view, corners, slide)
  if (!box) {
    const anchor = beside ? doc.nodes[beside] : undefined
    if (!anchor) return null
    slide = { x: nodes[0].position.x - anchor.position.x, z: nodes[0].position.z - anchor.position.z }
    box = boundsAfter(view, corners, slide)
    if (!box) return null
  }

  for (let round = 0; round < ROUNDS; round++) {
    const { dx, dy } = travel(box, view.room)
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) break
    // Slide so that the point of the ground now under the middle of the box is drawn where the middle should be.
    const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }
    const from = view.onPlane(middle, planeY)
    const to = view.onPlane({ x: middle.x + dx, y: middle.y + dy }, planeY)
    if (!from || !to) break
    const next = { x: slide.x + from.x - to.x, z: slide.z + from.z - to.z }
    const moved = boundsAfter(view, corners, next)
    if (!moved) break
    slide = next
    box = moved
  }
  return slide
}
