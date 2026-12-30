import { FIT_MARGIN } from '../geometry/fitMargin'
import { exactRoutes } from '../geometry/routing'
import { leastAndMost, shapeBoxes, sheetRect } from '../model/geometry'
import { layerHeights } from '../model/layerRoom'
import { visibleEdges, visibleNodes } from '../model/layers'
import type { ArchDocument, CameraPose, ID } from '../model/types'
import { asksClearest, clearestView } from './clearestView'
import { cornersOfNames, cornersOfNamesDrawn, opened, PICTURE_SIZE } from './pictureNames'

/**
 * The height of a picture of a whole diagram that fits the drawing at a given width, so that a wide drawing gets
 * no empty bands above and below it and a tall one is not drawn small. The picture is framed by the page that
 * draws it (src/export/capture.ts), which keeps everything in the frame at any size: this reckons the shape
 * of what will be framed from the drawing alone, from the direction that the camera looks in.
 */

type Point = readonly [x: number, y: number, z: number]

/** The least and the most height, as a part of the width. */
const FLATTEST = 0.2
const TALLEST = 2

/** The directions from which the named cameras look, as the stage has them: the turn about the upright and the height over the ground, in degrees. */
const LOOKS: Readonly<Record<string, readonly [turn: number, over: number]>> = { iso: [35, 35], top: [0, 90], front: [0, 6], side: [90, 6] }

/**
 * How long the ways of the connectors are looked for, in thousandths of a second. Past it the picture is framed by
 * its shapes and its sheets alone: a way round widens the frame a little, and in a large drawing it takes long to find.
 */
export const BENDS_TAKE_AT_MOST_MS = 1500

/** The stage's lens is 35 degrees tall. */
const LENS = 17.5

const radians = (degrees: number): number => (degrees * Math.PI) / 180
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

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

/** What the page frames: the corners of the shapes that are shown and of the names under them, the bends of the connectors and, in 3D, the corners of the sheets. */
function framed(view: ArchDocument, flat: boolean, clock: () => number): Point[] {
  const points: Point[] = shapeBoxes(view, visibleNodes(view)).flatMap(({ min, max }) =>
    [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z): Point => [x, y, z]))),
  )
  for (const { x, y, z } of cornersOfNames(view)) points.push([x, y, z])
  const ways = waysInTime(view, clock)
  for (const edge of visibleEdges(view)) for (const { x, y, z } of ways?.get(edge.id)?.points ?? []) points.push([x, y, z])
  if (flat || !view.settings.showLayerPlanes) return points
  const { minX, maxX, minZ, maxZ } = sheetRect(view)
  const heights = layerHeights(view, view.settings.layerSpacing)
  for (const layer of view.layers) {
    if (!layer.visible) continue
    const y = heights.get(layer.id) ?? 0
    points.push([minX, y, minZ], [maxX, y, minZ], [minX, y, maxZ], [maxX, y, maxZ])
  }
  return points
}

/** The direction from what a saved view looks at to where its camera stands: the turn and the height over the ground, in degrees. */
function lookOf({ position, target }: CameraPose): readonly [turn: number, over: number] {
  const [x, y, z] = position.map((at, axis) => at - target[axis])
  return [(Math.atan2(x, z) * 180) / Math.PI, (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI]
}

/** How the picture looks at the drawing: `flat`, or by a camera (`iso` and its like, or a saved view by its id or name). */
export interface LookAsked {
  flat: boolean
  camera?: string
}

/** The height for a picture of `width` of a diagram: null where nothing is shown in it. `clock`: thousandths of a second, for `BENDS_TAKE_AT_MOST_MS`. */
export function heightOfPicture(doc: ArchDocument, diagram: ID | null, width: number, { flat, camera = 'iso' }: LookAsked, clock: () => number = () => performance.now()): number | null {
  const view = opened(doc, diagram)
  if (!view) return null
  const points = framed(view, flat, clock)
  if (points.length === 0) return null
  const wanted = camera.trim().toLowerCase()
  const saved = view.views.find(({ id, name }) => id === camera || name.trim().toLowerCase() === wanted) ?? (!flat && asksClearest(camera, view.views) ? clearestView(view, { width, height: (width * PICTURE_SIZE.height) / PICTURE_SIZE.width }) : null)
  const [turn, over] = (flat ? LOOKS.top : saved ? lookOf(saved.pose) : Object.hasOwn(LOOKS, wanted) ? LOOKS[wanted] : LOOKS.iso).map(radians)
  const right: Point = [Math.cos(turn), 0, -Math.sin(turn)]
  const up: Point = [-Math.sin(turn) * Math.sin(over), Math.cos(over), -Math.cos(turn) * Math.sin(over)]
  const toCamera: Point = [Math.sin(turn) * Math.cos(over), Math.sin(over), Math.cos(turn) * Math.cos(over)]
  const spans = [0, 1, 2].map((axis) => leastAndMost(points.map((point) => point[axis])))
  const middle = spans.map(({ least, most }) => (least + most) / 2) as unknown as Point
  const reach = Math.hypot(...spans.map(({ least, most }) => most - least)) / 2
  // What is nearer to the camera is drawn larger; seen flat, or from straight above by the flat view, nothing is.
  const far = flat || saved?.pose.projection === 'orthographic' ? Number.POSITIVE_INFINITY : Math.max(reach, 1) / Math.sin(radians(LENS))
  const seenAt = (point: Point): { across: number; along: number } => {
    const from: Point = [point[0] - middle[0], point[1] - middle[1], point[2] - middle[2]]
    const nearer = far === Number.POSITIVE_INFINITY ? 1 : 1 / (1 - dot(from, toCamera) / far)
    return { across: dot(from, right) * nearer, along: dot(from, up) * nearer }
  }
  const seen = points.map(seenAt)
  const wide = leastAndMost(seen.map(({ across }) => across))
  const tall = leastAndMost(seen.map(({ along }) => along))
  const across = Math.max(wide.most - wide.least, 1)
  // The page centres what it frames. What it draws beside that, a name with the line of a link under it, needs its
  // room on both sides of the middle.
  const centre = (tall.least + tall.most) / 2
  const names = cornersOfNamesDrawn(view, (width * (1 - FIT_MARGIN)) / across).map(({ x, y, z }) => Math.abs(seenAt([x, y, z]).along - centre))
  const shape = Math.max(tall.most - tall.least, 2 * leastAndMost(names).most) / across
  return Math.round(width * Math.min(TALLEST, Math.max(FLATTEST, shape)))
}
