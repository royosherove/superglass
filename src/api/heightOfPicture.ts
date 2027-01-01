import { FIT_MARGIN } from '../geometry/fitMargin'
import { exactRoutes } from '../geometry/routing'
import { leastAndMost, shapeBoxes } from '../model/geometry'
import { visibleEdges, visibleNodes } from '../model/layers'
import type { ArchDocument, ID, Vec3 } from '../model/types'
import { asksClearest, clearestView } from './clearestView'
import { onStage, poseOfCamera, shapeOfPicture } from './fittedScale'
import { awayFrom, isLow } from './pictureEye'
import { cornersOfBarWords, cornersOfNames, cornersOfNamesDrawn, opened, PICTURE_SIZE } from './pictureNames'

/**
 * The height of a picture of a whole diagram that fits the drawing at a given width, so that a wide drawing gets
 * no empty bands above and below it and a tall one is not drawn small. The picture is framed by the page that
 * draws it (src/export/capture.ts), which keeps everything in the frame at any size: this reckons the shape
 * of what will be framed from the drawing alone. In 3D that is the frame that ./fittedScale.ts reckons, from the
 * camera that the picture is asked with.
 */

/** The least and the most height, as a part of the width. */
const FLATTEST = 0.2
const TALLEST = 2

/**
 * How long the ways of the connectors are looked for, in thousandths of a second. Past it the picture is framed by
 * its shapes and its sheets alone: a way round widens the frame a little, and in a large drawing it takes long to find.
 */
export const BENDS_TAKE_AT_MOST_MS = 1500

/** The ways of the connectors, or null where they are not all found in time. */
function waysInTime(view: ArchDocument, clock: () => number): ReturnType<typeof exactRoutes> | null {
  const until = clock() + BENDS_TAKE_AT_MOST_MS
  const late = new Error('late')
  try {
    return exactRoutes(view, () => {
      if (clock() > until) throw late
    })
  } catch (error) {
    if (error === late) return null
    throw error
  }
}

/** The places that the connectors go by: none where they are not all found in time. */
function bends(view: ArchDocument, clock: () => number): Vec3[] {
  const ways = waysInTime(view, clock)
  return visibleEdges(view).flatMap((edge) => ways?.get(edge.id)?.points ?? [])
}

/**
 * The shape of a flat picture, its height over its width: of the shapes that are shown, the names under them, the words
 * beside the bars of a Sankey and the bends of the connectors.
 */
function flatShape(view: ArchDocument, width: number, ways: readonly Vec3[]): number | null {
  const shapes = shapeBoxes(view, visibleNodes(view)).flatMap(({ min, max }) => [min, max])
  if (shapes.length === 0) return null
  const points = [...shapes, ...cornersOfNames(view), ...cornersOfBarWords(view), ...ways]
  const [wide, tall] = [leastAndMost(points.map(({ x }) => x)), leastAndMost(points.map(({ z }) => z))]
  const across = Math.max(wide.most - wide.least, 1)
  // The page centres what it frames. What it draws beside that, a name with the line of a link under it, needs its
  // room on both sides of the middle.
  const centre = (tall.least + tall.most) / 2
  const names = cornersOfNamesDrawn(view, (width * (1 - FIT_MARGIN)) / across).map(({ z }) => Math.abs(z - centre))
  return Math.max(tall.most - tall.least, 2 * leastAndMost(names).most) / across
}

/** The shape of a 3D picture from a camera: a saved view by its name or id, or one that every diagram has; the usual one where none has that name. */
function shapeIn3d(view: ArchDocument, width: number, camera: string, layerNames: boolean, ways: readonly Vec3[]): number | null {
  const pose = poseOfCamera(view, camera, undefined, PICTURE_SIZE) ?? (asksClearest(camera, view.views) ? clearestView(view, PICTURE_SIZE)?.pose : undefined)
  // Seen from low, the names under shapes stand up over them, and the frame has them there.
  const lying = pose && isLow(awayFrom(pose)) ? () => [] : (scale: number) => cornersOfNamesDrawn(view, scale)
  return shapeOfPicture(view, { width, stage: PICTURE_SIZE, layerNames }, pose, onStage(view, ways), lying)
}

/** How the picture looks at the drawing: `flat`, or by a camera (`iso` and its like, or a saved view by its id or name), with the names of the layers unless it says false. */
export interface LookAsked {
  flat: boolean
  camera?: string
  layerNames?: boolean
}

/** The height for a picture of `width` of a diagram: null where nothing is shown in it. `clock`: thousandths of a second, for `BENDS_TAKE_AT_MOST_MS`. */
export function heightOfPicture(doc: ArchDocument, diagram: ID | null, width: number, { flat, camera = 'iso', layerNames = true }: LookAsked, clock: () => number = () => performance.now()): number | null {
  const view = opened(doc, diagram)
  if (!view) return null
  const ways = bends(view, clock)
  const shape = flat ? flatShape(view, width, ways) : shapeIn3d(view, width, camera, layerNames, ways)
  return shape === null ? null : Math.round(width * Math.min(TALLEST, Math.max(FLATTEST, shape)))
}
