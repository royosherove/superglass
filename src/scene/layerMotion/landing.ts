import { footprintCorners, nodeBaseY, nodeStandingHeight } from '../../model/geometry'
import type { ArchDocument, ID, Vec3 } from '../../model/types'
import type { StagePart, Viewport } from '../stage/math'

/**
 * Whether shapes that were sent to another layer landed in view: the ONE question that is asked before the
 * camera is (./follow.ts asks it, of every send; the arrangement of one layer asks it of that layer's shapes,
 * ui/connectors/arrange/commands.ts). In view is where a thing can be seen: whole in the part of the stage
 * that the bars and cards of the interface leave free, and in none of the corners something stands in. Both
 * are the camera rig's to say (stage/freeNow.ts); no list of bars is kept here. The camera's own least move
 * keeps a shape inside the room a fit goes into, which is smaller: it leaves a strip free under the stage's top
 * where no bar stands. Asked of a shape that landed in that strip it brought the whole picture down, where the
 * landing place was in the window all along.
 *
 * Pure: the stage is handed over as numbers and as the function that says where it draws a point.
 */

/** The stage as the question reads it, in pixels from its top left-hand corner. */
export interface StageSeen extends Viewport {
  /** The part of the stage that the bars and cards of the interface leave free; null where nothing floats: the whole stage. */
  free: StagePart | null
  /** The corners of the stage that something stands in: the view buttons, the legend, the view cube. */
  corners: readonly StagePart[]
  /** Where the stage draws a point of the diagram once the camera rests; null where it draws it nowhere (behind the lens). */
  draws: (point: Vec3) => { x: number; y: number } | null
}

/**
 * Whether the stage shows the body of every one of the shapes whole where the document has it, under nothing
 * that floats over it: every corner of the body's box inside the free part of the stage, and the box clear of
 * each corner something stands in. A shape the document does not have asks nothing.
 */
export function landedInView(doc: ArchDocument, ids: readonly ID[], stage: StageSeen): boolean {
  return ids.every((id) => {
    const node = doc.nodes[id]
    if (!node) return true
    const base = nodeBaseY(doc, node)
    let left = Infinity
    let right = -Infinity
    let top = Infinity
    let bottom = -Infinity
    for (const corner of footprintCorners(node))
      for (const y of [base, base + nodeStandingHeight(node)]) {
        const at = stage.draws({ x: corner.x, y, z: corner.z })
        if (!at) return false
        left = Math.min(left, at.x)
        right = Math.max(right, at.x)
        top = Math.min(top, at.y)
        bottom = Math.max(bottom, at.y)
      }
    const room = stage.free ?? { x: 0, y: 0, width: stage.width, height: stage.height }
    if (left < room.x || right > room.x + room.width || top < room.y || bottom > room.y + room.height) return false
    return stage.corners.every((corner) => right <= corner.x || left >= corner.x + corner.width || bottom <= corner.y || top >= corner.y + corner.height)
  })
}
