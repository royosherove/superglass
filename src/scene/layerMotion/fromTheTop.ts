import { footprintCorners, nodeBaseY } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, Vec3 } from '../../model/types'
import { tabReach } from '../stage/bounds'
import { layerSheet } from '../stage/sheets/sheetBox'
import type { Viewport } from '../stage/math'
import type { LayersBack } from './changes'

/**
 * From how high a layer that is brought back glides in: the least height over its place at which the whole of it
 * is over the top edge of the stage (./follow.ts asks, ./motion.ts runs the course from there).
 *
 * A height is tried against a view, which says where it draws a point. A point that is raised goes up the page
 * until it is over the top edge. Where a point of the layer that the view shows never is, the view has no top to
 * come from and the answer is null: a flat view draws a point at the same place whatever its height, and through
 * a lens that looks straight down a point comes nearer and passes behind the lens without crossing that edge.
 * A point that the view shows at no height asks nothing: the part of a wide layer that lies beside the stage and
 * behind the lens, where the view is close.
 *
 * Pure: a view is handed over as the size of its stage and the function that says where it draws a point.
 */

/** A view of the stage: its size, and where it draws a point of the diagram, in pixels from its top left-hand corner; null where it draws it nowhere (behind the lens). */
export interface View extends Viewport {
  draws: (point: Vec3) => { x: number; y: number } | null
}

/** The first height that is tried, in units of the diagram, and the greatest: no layer comes from further over its place. */
const FIRST = 32
const MOST = FIRST * 2 ** 16
/** How often the height that was found is halved toward the least one: to a thousandth of it. */
const ROUNDS = 10
/** How far over the top edge the lowest point begins, in pixels: a first frame that is a moment on shows nothing either. */
const CLEAR = 4
/** How many steps along each side a sheet is asked at: where the view is close, the part of a sheet that it shows ends between the corners. */
const ALONG = 8

/** Where a view has a point that is raised by so much: under the top edge (on the stage, beside it or below it), over it, or behind the lens. */
function placeOf(point: Vec3, by: number, view: View): 'under' | 'over' | 'behind' {
  const at = view.draws({ x: point.x, y: point.y + by, z: point.z })
  return at === null ? 'behind' : at.y < -CLEAR ? 'over' : 'under'
}

/** Whether a view shows a point where it stands. */
function onStage(point: Vec3, view: View): boolean {
  const at = view.draws(point)
  return at !== null && at.x >= 0 && at.x <= view.width && at.y >= 0 && at.y <= view.height
}

/**
 * The least height at which one view draws one point over the top edge; null where no height does and the view
 * shows the point. Nought for a point that asks nothing: it is over the edge or behind the lens where it stands,
 * or it passes behind the lens from beside the stage, seen at no height.
 */
function leastOver(point: Vec3, view: View): number | null {
  if (placeOf(point, 0, view) !== 'under') return 0
  let under = 0
  let past = FIRST
  while (placeOf(point, past, view) === 'under') {
    under = past
    past *= 2
    if (past > MOST) return null
  }
  for (let round = 0; round < ROUNDS; round++) {
    const between = (under + past) / 2
    if (placeOf(point, between, view) === 'under') under = between
    else past = between
  }
  // The first height past the stage: over the top edge, or behind the lens with that edge never crossed. Raised, a
  // point moves on the page straight away from where the lens looks straight down: one that goes behind the lens
  // went down the page, and off the stage where it stands it was never on it.
  if (placeOf(point, past, view) === 'over') return past
  return onStage(point, view) ? null : 0
}

/**
 * The least height at which every one of the views draws every one of the points over the top edge of the stage,
 * in units of the diagram. Null where one of the views has no top to come from, and where there is no view.
 */
export function heightOverTheTop(points: readonly Vec3[], views: readonly View[]): number | null {
  if (views.length === 0) return null
  let height = 0
  for (const view of views)
    for (const point of points) {
      const least = leastOver(point, view)
      if (least === null) return null
      height = Math.max(height, least)
    }
  return height
}

/**
 * The points of the layers that come back, where the document has them: the sheet of each at its layer's height,
 * as far to either side as the layer's name reaches, at its corners and at even steps between them, and the
 * corners of the base of each shape.
 */
export function layerPoints(doc: ArchDocument, back: LayersBack): Vec3[] {
  const names = tabReach(doc)
  const steps = Array.from({ length: ALONG + 1 }, (_, step) => step / ALONG)
  const sheets = back.layers.flatMap((id) => {
    // Each layer by its own sheet: a sheet fits the shapes of its layer, or the whole drawing where a person chose that.
    const rect = layerSheet(doc, id)
    const [minZ, maxZ] = [rect.minZ - names, rect.maxZ + names]
    const y = layerElevation(doc, id)
    return steps.flatMap((across) => steps.map((deep) => ({ x: rect.minX + across * (rect.maxX - rect.minX), y, z: minZ + deep * (maxZ - minZ) })))
  })
  const bases = back.shapes.flatMap((id) => {
    const y = nodeBaseY(doc, doc.nodes[id])
    return footprintCorners(doc.nodes[id]).map((corner) => ({ x: corner.x, y, z: corner.z }))
  })
  return [...sheets, ...bases]
}
