import type { FitOptions } from '../../scene/bridge'
import { BAR_ROOM } from '../../scene/stage/constants'

/** A part of the stage in its px from the top left-hand corner, as a fit of the stage takes one. */
export type StagePart = NonNullable<FitOptions['into']>

/** Where the stage rests after it has framed a drawing by itself. */
export interface FlatFraming {
  /** The view mode the stage is in. */
  mode: '2d' | '3d'
  /** The size of the stage in px. */
  stage: { width: number; height: number }
  /** How many px a unit of the drawing takes. */
  zoom: number
  /** The place of the drawing that stands in the middle of the stage. */
  middle: { x: number; z: number }
  /** The box of what the stage frames, on the ground. */
  framed: { minX: number; maxX: number; minZ: number; maxZ: number }
}

/**
 * The zoom of the flat fit that the two strips of the bars bound: the height of the stage less the strip at the
 * top and the strip at the foot, over the depth of what is framed.
 */
export const zoomBetweenStrips = (stageHeight: number, depth: number): number => (stageHeight - 2 * BAR_ROOM) / depth

/** How near the stage rests to the fit between the strips where it is that fit: a share of the zoom, and px of the middle. */
const SAME_ZOOM = 1 / 1000
const SAME_PLACE_PX = 1

/**
 * The part of the stage that an example opened in the flat view is fitted into where it keeps `topRoom` px free
 * at the top instead of the strip of the bars: from there down to the strip of the bars at the foot, over the
 * whole width. The foot of the drawing stays where the fit of the stage puts it, and the drawing is larger.
 *
 * Null where the stage does not rest on the fit that the two strips bound, and its own framing is what stays:
 * in the 3D view; where a card, a dock or a legend takes a part of the stage (the drawing is smaller there, or
 * beside the middle); where the width of the stage bounds the fit, today or with the larger picture; on a stage
 * too low to hold the part. And for a `topRoom` that is no whole number from 0 to the strip of the bars.
 */
export function flatStartPart(topRoom: number, at: FlatFraming): StagePart | null {
  if (!Number.isInteger(topRoom) || topRoom < 0 || topRoom > BAR_ROOM) return null
  if (at.mode !== '2d') return null
  const { width, height } = at.stage
  const { minX, maxX, minZ, maxZ } = at.framed
  const depth = maxZ - minZ
  if (!(width > 0) || !(height > 2 * BAR_ROOM) || !(depth > 0)) return null
  const fitted = zoomBetweenStrips(height, depth)
  if (Math.abs(at.zoom - fitted) > fitted * SAME_ZOOM) return null
  const beside = Math.max(Math.abs(at.middle.x - (minX + maxX) / 2), Math.abs(at.middle.z - (minZ + maxZ) / 2))
  if (beside * fitted > SAME_PLACE_PX) return null
  const part = { x: 0, y: topRoom, width, height: height - topRoom - BAR_ROOM }
  if ((maxX - minX) * (part.height / depth) > width) return null
  return part
}
