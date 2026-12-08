import type { NodeItem, Vec3 } from '../../model/types'
import { resizeRoom } from './crowding'
import type { ResizeRoom } from './crowding'
import { resizeHandlePoint } from './resizeMath'
import { screenLength } from './screenSpace'
import type { ViewInfo } from './screenSpace'

/**
 * The room a shape's top face, at world height `top`, has on screen for its resize handles: how far apart the
 * middles of its opposite sides are drawn right now (zoomed far out, or tilted away, the handles would pile up).
 * The squares and the rotate knob ask it (NodeHandles.tsx), and so does the height's handle, which comes nearer
 * and carries no word at rest where the corner handles have no room (heightStand.ts).
 */
export function faceRoom(node: NodeItem, top: number, view: ViewInfo): ResizeRoom {
  const sideMiddle = (x: -1 | 0 | 1, z: -1 | 0 | 1): Vec3 => {
    const p = resizeHandlePoint(node, { x, z })
    return { x: p.x, y: top, z: p.z }
  }
  const across = (a: Vec3, b: Vec3) => screenLength(view.camera, view.viewportHeight, a, b)
  return resizeRoom(across(sideMiddle(-1, 0), sideMiddle(1, 0)), across(sideMiddle(0, -1), sideMiddle(0, 1)))
}
