import { FIT_MARGIN, WIDEST_LENS_ZOOM } from '../geometry/fitMargin'
import { nameColumns, namePlate, plateCorners, platesOf } from '../geometry/layerNamePlate'
import type { ScreenAxes } from '../geometry/layerNamePlate'
import { roughTabWidth, tabLabel } from '../geometry/layerNameTab'
import { basesOf, leastAndMost, shapeBoxes } from '../model/geometry'
import { layerHeights } from '../model/layerRoom'
import { visibleNodes } from '../model/layers'
import { sheetShapeOf } from '../model/layerSheet'
import { sheetOutline, sheetPlaces } from '../model/sheetPlace'
import { storeyPlaces } from '../model/storey'
import type { ArchDocument, CameraPose, Vec3 } from '../model/types'
import { eyeOf, USUAL } from './hiddenIn3d'
import type { Eye } from './hiddenIn3d'
import { lyingNames } from './pictureNames'

/**
 * HOW LARGE A PICTURE OF THE WHOLE DIAGRAM IN 3D DRAWS IT, by reckoning alone: how many pixels one unit of the
 * drawing takes at a place. Such a picture is taken from the usual view where no camera was asked, whatever view the
 * diagram opens with, and is fitted to everything that it holds, as `stillFit` of src/export/capture.ts fits it: the shapes and their names,
 * the sheets of the layers and the names beside those sheets. The sheets count where they are hidden too, as long as
 * the names of the layers stand where they were.
 */

/** How many pixels one unit of the drawing takes at a place. */
export type ScaleAt = (at: Vec3) => number

export interface FittedPicture {
  /** The size of the file, in pixels. */
  width: number
  height: number
  /** The page that the picture is taken of, in pixels: a layer's name is held at a size that can be read there. */
  stage: { width: number; height: number }
  /** Whether the picture has the names of the layers. */
  layerNames: boolean
}

const RADIANS = Math.PI / 180

/** The right and the up of a picture that is taken from so far round and so far up, in radians. */
const axesOf = (round: number, up: number): ScreenAxes => ({
  right: { x: Math.cos(round), y: 0, z: -Math.sin(round) },
  up: { x: -Math.sin(round) * Math.sin(up), y: Math.cos(up), z: -Math.cos(round) * Math.sin(up) },
})
const USUAL_AXES = axesOf(USUAL.round * RADIANS, USUAL.up * RADIANS)

function axesFrom({ position, target }: CameraPose): ScreenAxes {
  const [x, y, z] = position.map((at, axis) => at - target[axis])
  return axesOf(Math.atan2(x, z), Math.atan2(y, Math.hypot(x, z)))
}

/** The layers that show, each with its sheet and how high it stands. */
function sheetsShown(view: ArchDocument) {
  const { layers } = sheetPlaces(view, true)
  const heights = layerHeights(view, view.settings.layerSpacing)
  const storeys = storeyPlaces(view.layers)
  return view.layers.flatMap((layer, at) => {
    const rect = layers.get(layer.id)
    return layer.visible && rect ? [{ rect, y: heights.get(layer.id) ?? 0, width: roughTabWidth(tabLabel(layer.name)), rim: sheetOutline(sheetShapeOf(layer), rect), floor: storeys[at].storey }] : []
  })
}

/** The corners of the names of the layers as this eye has them. */
function namesBeside(sheets: ReturnType<typeof sheetsShown>, size: number | undefined, eye: Eye, axes: ScreenAxes): Vec3[] {
  return nameColumns(sheets, size).flatMap((column, at) => {
    if (column.leftOut) return []
    const { y, width: own } = sheets[at]
    return platesOf(column, own).flatMap(({ width, down }) => {
      const plate = namePlate(axes, column.rect, width, ({ head }) => eye.seen({ x: head.x, y, z: head.z })?.scale ?? 1, column.widest, column.rim, column.size)
      return plateCorners(plate, y, width, down)
    })
  })
}

/** The eye of the stage that a picture of the whole diagram is taken of, and so many times as large as that stage the picture draws it. `pose`: the camera; the usual view where none is given. Null where nothing is shown, and where a part of it is behind the camera. */
function fitted(view: ArchDocument, { width, height, stage, layerNames }: FittedPicture, pose?: CameraPose): { eye: Eye; times: number } | null {
  const held: Vec3[] = shapeBoxes(view, visibleNodes(view)).flatMap(({ min, max }) => [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => ({ x, y, z })))))
  for (const { corners, y } of lyingNames(view, basesOf(view))) held.push(...corners.map(({ x, z }) => ({ x, y, z })))
  const sheets = layerNames || view.settings.showLayerPlanes ? sheetsShown(view) : []
  for (const { rect, y } of sheets) held.push(...[rect.minX, rect.maxX].flatMap((x) => [rect.minZ, rect.maxZ].map((z) => ({ x, y, z }))))
  const eye = eyeOf({ ...view, views: pose ? [{ id: '', name: '', start: true, pose }] : [] }, held, stage)
  if (!eye) return null
  const points = [...held, ...(layerNames ? namesBeside(sheets, view.settings.layerFontSize, eye, pose ? axesFrom(pose) : USUAL_AXES) : [])]
  const seen = points.flatMap((at) => eye.seen(at) ?? [])
  if (seen.length < points.length) return null
  const [across, down] = [leastAndMost(seen.map(({ x }) => x)), leastAndMost(seen.map(({ y }) => y))]
  const times = (1 - FIT_MARGIN) * Math.min(width / Math.max(across.most - across.least, 1), height / Math.max(down.most - down.least, 1))
  return { eye, times }
}

/** How large a picture of the whole diagram in 3D from the usual view draws it. Null where nothing is shown. */
export function fittedScale(view: ArchDocument, picture: FittedPicture): ScaleAt | null {
  const fit = fitted(view, picture)
  return fit && ((at) => (fit.eye.seen(at)?.scale ?? Infinity) * fit.times)
}

/**
 * How many times as large as on its stage a picture of the whole diagram from this camera draws it. Null where nothing
 * is shown, and where the page takes the camera back for the picture (`WIDEST_LENS_ZOOM`): what it draws then is not
 * what the camera sees on the stage.
 */
export function fittedTimes(view: ArchDocument, picture: FittedPicture, pose: CameraPose): number | null {
  const fit = fitted(view, picture, pose)
  const whole = Math.min(picture.width / picture.stage.width, picture.height / picture.stage.height)
  return fit && fit.times / whole >= WIDEST_LENS_ZOOM ? fit.times : null
}
