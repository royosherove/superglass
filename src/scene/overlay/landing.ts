import { createNode } from '../../model/defaults'
import type { NewNodeInput } from '../../model/defaults'
import { isLayerVisible } from '../../model/layers'
import { apartOnStage } from '../../store/apartOnStage'
import { useDoc } from '../../store/docStore'
import { isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { freeSpot, shapeRoom } from './freeSpot'
import type { Spot } from './freeSpot'

/** Clear space kept between a picture that lands and the shapes around it, at least. */
const LANDING_GAP = 20
/** How far apart the spots tried for a landing are, at least. */
const LANDING_STEP = 10

/**
 * Where a new shape lands on the stage as it is now: the spot asked for when nothing is there, else the nearest
 * free spot to it, so a picture brought in never covers a shape that is already drawn (nor the name under one).
 *
 * What is "there" is what is seen there: the shapes of the layer it lands on, and in the 2D view those of
 * every visible layer, since they are all drawn on the one sheet. A zone is a region shapes are put into, so
 * it is not in the way; nor is a shape that "show only" has put out of sight, which takes up no room on the
 * stage for as long as it is (docs/ARCHITECTURE.md §4.17).
 */
export function landingSpot(input: NewNodeInput, at: Spot): Spot {
  const doc = apartOnStage(useDoc.getState().doc)
  const flat = useUI.getState().viewMode === '2d'
  const taken = Object.values(doc.nodes)
    .filter((n) => n.kind !== 'zone' && isNodeShown(n.id) && (n.layerId === input.layerId || (flat && isLayerVisible(doc, n.layerId))))
    .map(shapeRoom)
  if (taken.length === 0) return at
  const grid = doc.settings.snapToGrid ? doc.settings.gridSize : 0
  // Whole grid cells, so a spot that was on the grid stays on it.
  const step = grid > 0 ? grid * Math.ceil(LANDING_STEP / grid) : LANDING_STEP
  // The shape as it will be, at the origin: the room it takes is measured around its own position.
  const room = shapeRoom(createNode({ ...input, x: 0, z: 0 }))
  return freeSpot(at, room, taken, { step, gap: Math.max(grid, LANDING_GAP) })
}
