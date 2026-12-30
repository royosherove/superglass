import { FIT_MARGIN } from '../geometry/fitMargin'
import { nameColumns, namePlate, plateCorners, platesOf } from '../geometry/layerNamePlate'
import type { ScreenAxes } from '../geometry/layerNamePlate'
import { roughTabWidth, tabLabel } from '../geometry/layerNameTab'
import { basesOf, leastAndMost, shapeBoxes } from '../model/geometry'
import { layerHeights } from '../model/layerRoom'
import { visibleNodes } from '../model/layers'
import { sheetShapeOf } from '../model/layerSheet'
import { sheetOutline, sheetPlaces } from '../model/sheetPlace'
import { storeyPlaces } from '../model/storey'
import type { ArchDocument, Vec3 } from '../model/types'
import { eyeOf, USUAL } from './hiddenIn3d'
import type { Eye } from './hiddenIn3d'
import { lyingNames } from './pictureNames'

/**
 * HOW LARGE A PICTURE OF THE WHOLE DIAGRAM IN 3D DRAWS IT, by reckoning alone: how many pixels one unit of the
 * drawing takes at a place. Such a picture is taken from the usual view, whatever view the diagram opens with, and
 * is fitted to everything that it holds, as `stillFit` of src/export/capture.ts fits it: the shapes and their names,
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

/** The right and the up of a picture from the usual view. */
const AXES: ScreenAxes = {
  right: { x: Math.cos(USUAL.round * RADIANS), y: 0, z: -Math.sin(USUAL.round * RADIANS) },
  up: { x: -Math.sin(USUAL.round * RADIANS) * Math.sin(USUAL.up * RADIANS), y: Math.cos(USUAL.up * RADIANS), z: -Math.cos(USUAL.round * RADIANS) * Math.sin(USUAL.up * RADIANS) },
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
function namesBeside(sheets: ReturnType<typeof sheetsShown>, size: number | undefined, eye: Eye): Vec3[] {
  return nameColumns(sheets, size).flatMap((column, at) => {
    if (column.leftOut) return []
    const { y, width: own } = sheets[at]
    return platesOf(column, own).flatMap(({ width, down }) => {
      const plate = namePlate(AXES, column.rect, width, ({ head }) => eye.seen({ x: head.x, y, z: head.z })?.scale ?? 1, column.widest, column.rim, column.size)
      return plateCorners(plate, y, width, down)
    })
  })
}

/** How large a picture of the whole diagram in 3D draws it. Null where nothing is shown. */
export function fittedScale(view: ArchDocument, { width, height, stage, layerNames }: FittedPicture): ScaleAt | null {
  const held: Vec3[] = shapeBoxes(view, visibleNodes(view)).flatMap(({ min, max }) => [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => ({ x, y, z })))))
  for (const { corners, y } of lyingNames(view, basesOf(view))) held.push(...corners.map(({ x, z }) => ({ x, y, z })))
  const sheets = layerNames || view.settings.showLayerPlanes ? sheetsShown(view) : []
  for (const { rect, y } of sheets) held.push(...[rect.minX, rect.maxX].flatMap((x) => [rect.minZ, rect.maxZ].map((z) => ({ x, y, z }))))
  const eye = eyeOf({ ...view, views: [] }, held, stage)
  if (!eye) return null
  const seen = [...held, ...(layerNames ? namesBeside(sheets, view.settings.layerFontSize, eye) : [])].flatMap((at) => eye.seen(at) ?? [])
  const [across, down] = [leastAndMost(seen.map(({ x }) => x)), leastAndMost(seen.map(({ y }) => y))]
  const times = (1 - FIT_MARGIN) * Math.min(width / Math.max(across.most - across.least, 1), height / Math.max(down.most - down.least, 1))
  return (at) => (eye.seen(at)?.scale ?? Infinity) * times
}
