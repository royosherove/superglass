import { FIT_MARGIN, WIDEST_LENS_ZOOM } from '../geometry/fitMargin'
import { nameColumns, namePlate, NAMES_BACK_OFF, plateCorners, platesOf } from '../geometry/layerNamePlate'
import type { ScreenAxes } from '../geometry/layerNamePlate'
import { roughTabWidth, tabLabel } from '../geometry/layerNameTab'
import { basesOf, leastAndMost, shapeBoxes, sheetRect } from '../model/geometry'
import { layerHeights } from '../model/layerRoom'
import { visibleNodes } from '../model/layers'
import { sheetShapeOf } from '../model/layerSheet'
import { sheetOutline, sheetPlaces } from '../model/sheetPlace'
import { storeyPlaces, storeyRuns } from '../model/storey'
import { documentAsDrawn } from '../model/linkedDiagram'
import { startViewOf } from '../model/startView'
import { LAYER_TEXT_SIZE, layerTextSize } from '../model/textSize'
import type { ArchDocument, CameraPose, Projection, Vec3 } from '../model/types'
import { awayFrom, eyeAnywhere, eyeFrom, isLow, LENS, poseOf, straight, USUAL } from './pictureEye'
import type { Eye, Look } from './pictureEye'
import { cornersOfBarWords, cornersOfBoard, lyingNames, nameBoards } from './pictureNames'
import type { LyingName } from './pictureNames'

/**
 * HOW LARGE A PICTURE OF THE WHOLE DIAGRAM IN 3D DRAWS IT, by reckoning alone: how many pixels one unit of the
 * drawing takes at a place. Such a picture is taken from the usual view where no camera was asked, whatever view the
 * diagram opens with, and is fitted to everything that it holds, as `stillFit` of src/export/capture.ts fits it: the shapes and their names,
 * the names that stand up where its camera sees them, the sheets of the layers and the names beside those sheets. The sheets count where they are hidden too, as long as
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

/** From where a camera looks: so many degrees round, and over the ground. */
function lookOf(pose: CameraPose): { round: number; up: number } {
  const { x, y, z } = awayFrom(pose)
  return { round: straight({ x, y, z }) ? 0 : Math.atan2(x, z) / RADIANS, up: Math.atan2(y, Math.hypot(x, z)) / RADIANS }
}

function axesFrom(pose: CameraPose): ScreenAxes {
  const { round, up } = lookOf(pose)
  return axesOf(round * RADIANS, up * RADIANS)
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

/** The names of the layers as this eye has them, each by the corners of its plate. */
function namesBeside(sheets: ReturnType<typeof sheetsShown>, size: number | undefined, eye: Eye, axes: ScreenAxes): Vec3[][] {
  return nameColumns(sheets, size).flatMap((column, at) => {
    if (column.leftOut) return []
    const { y, width: own } = sheets[at]
    return platesOf(column, own).map(({ width, down }) => {
      const plate = namePlate(axes, column.rect, width, ({ head }) => eye.seen({ x: head.x, y, z: head.z })?.scale ?? 1, column.widest, column.rim, column.size)
      return plateCorners(plate, y, width, down)
    })
  })
}

/** What a picture of the whole diagram is fitted to, in pixels of the stage that it is taken of. */
interface Fit {
  eye: Eye
  /** So many times as large as that stage the picture draws it. */
  times: number
  middle: { x: number; y: number }
  /** How wide and how high what it is fitted to is. */
  size: { width: number; height: number }
  /** The names of the layers, each by the corners of its plate. */
  layerNames: Vec3[][]
}

/** `pose`: the camera; the usual view where none is given. Null where nothing is shown, and where a part of it is behind the camera. */
function fitted(view: ArchDocument, { width, height, stage, layerNames }: FittedPicture, pose?: CameraPose, shown = onStage(view)): Fit | null {
  const held = placesHeld(shown)
  const sheets = layerNames || view.settings.showLayerPlanes ? sheetsShown(view) : []
  for (const { rect, y } of sheets) held.push(...[rect.minX, rect.maxX].flatMap((x) => [rect.minZ, rect.maxZ].map((z) => ({ x, y, z }))))
  const from = (camera: CameraPose | null): Fit | null => {
    const eye = camera ? eyeAnywhere(camera, stage) : null
    if (!eye) return null
    const plates = layerNames ? namesBeside(sheets, view.settings.layerFontSize, eye, axesFrom(camera!)) : []
    const standing = nameBoards(documentAsDrawn(view, null), isLow(awayFrom(camera!))).flatMap((board) => cornersOfBoard(board, axesFrom(camera!)))
    const points = [...held, ...standing, ...plates.flat()]
    const seen = points.flatMap((at) => eye.seen(at) ?? [])
    if (seen.length < points.length) return null
    const [across, down] = [leastAndMost(seen.map(({ x }) => x)), leastAndMost(seen.map(({ y }) => y))]
    const size = { width: Math.max(across.most - across.least, 1), height: Math.max(down.most - down.least, 1) }
    const times = (1 - FIT_MARGIN) * Math.min(width / size.width, height / size.height)
    return { eye, times, size, middle: { x: (across.least + across.most) / 2, y: (down.least + down.most) / 2 }, layerNames: plates }
  }
  const fit = from(pose ?? cameraIn3d({ ...view, views: [] }, shown, stage))
  if (!pose || pose.projection === 'orthographic') return fit
  // From so near the page takes the camera back for the picture, the same way round.
  const whole = Math.min(width / stage.width, height / stage.height)
  return fit && fit.times / whole >= WIDEST_LENS_ZOOM ? fit : from(poseOf({ ...lookOf(pose), projection: pose.projection }, held, stage))
}

/** What a 3D view of the whole diagram has in it beside the sheets of its layers. */
export interface OnStage {
  shapes: ReturnType<typeof shapeBoxes>
  /** The names that lie under their shapes and on them. */
  names: readonly LyingName[]
  /** The places that the connectors go by. */
  ways: readonly Vec3[]
  /** The corners of the words beside the bars of its Sankeys. */
  words: readonly Vec3[]
}

export const onStage = (view: ArchDocument, ways: readonly Vec3[] = [], names: readonly LyingName[] = lyingNames(view, basesOf(view))): OnStage => ({ shapes: shapeBoxes(view, visibleNodes(view)), names, ways, words: cornersOfBarWords(view) })

/** How far the name of a layer reaches from the rim of its sheet at its usual size, as the stage frames a drawing (`TAB_REACH` of src/scene/stage/bounds.ts). */
const NAME_REACH = 34

/**
 * The box that the stage frames a whole diagram by (`fitBox` of src/scene/stage/bounds.ts), by its corners: round its shapes, the names that lie
 * under them, the words beside its bars, the ways of its connectors and the sheets of its layers with the reach of their names toward the reader.
 */
function boxOnStage(view: ArchDocument, { shapes, names, ways, words }: OnStage, fromNorth = false): Vec3[] {
  const places: Vec3[] = shapes.flatMap(({ min, max }) => [min, max])
  if (places.length === 0) return places
  // Names that face the camera stand on their shapes, and the stage counts none.
  if (view.settings.labelMode !== 'billboard') for (const { corners, y } of names) places.push(...corners.map(({ x, z }) => ({ x, y, z })))
  places.push(...ways, ...words)
  const { minX, maxX, minZ, maxZ } = sheetRect(view)
  const reach = NAME_REACH * Math.max(1, layerTextSize(view.settings) / LAYER_TEXT_SIZE)
  const heights = layerHeights(view, view.settings.layerSpacing)
  for (const layer of view.layers) {
    const y = heights.get(layer.id)
    if (layer.visible && y !== undefined) places.push({ x: minX, y, z: minZ - (fromNorth ? reach : 0) }, { x: maxX, y, z: maxZ + (fromNorth ? 0 : reach) })
  }
  const [x, y, z] = [places.map((at) => at.x), places.map((at) => at.y), places.map((at) => at.z)].map(leastAndMost)
  return [x.least, x.most].flatMap((east) => [y.least, y.most].flatMap((high) => [z.least, z.most].map((south) => ({ x: east, y: high, z: south }))))
}

/**
 * The camera that a diagram is looked at with in 3D: from `look`, else that of the view it opens with, else the
 * usual one as the page frames it by itself. Null where nothing is shown.
 */
export function cameraIn3d(view: ArchDocument, held: OnStage, stage: FittedPicture['stage'], look?: Look): CameraPose | null {
  const own = look ? undefined : startViewOf(view.views)?.pose
  if (own) return held.shapes.length > 0 ? own : null
  const places = boxOnStage(view, held, look && Math.cos(look.round * RADIANS) < 0)
  if (places.length === 0) return null
  const pose = poseOf(look ?? USUAL, places, stage)
  return look && !(look.round === USUAL.round && look.up === USUAL.up) ? pose : beforeTheFade(view, namesWhole(view, pose, stage), stage)
}

/** A layer over another begins to fade where its sheet fills so much of the view, and each storey further down later (`DIVE` of src/scene/layerDive.ts). */
const FADES_AT = 1.05
const LATER_EACH_STOREY = 1.6
/** So much further back than that the stage frames a whole diagram (`SOLID_MARGIN` of src/scene/stage/rig/framing.ts). */
const CLEAR_OF_THE_FADE = 1.01

/** The usual camera as far back as the stage takes it so that no layer fades (`solidScale` of src/scene/stage/rig/framing.ts). */
function beforeTheFade(view: ArchDocument, pose: CameraPose, stage: FittedPicture['stage']): CameraPose {
  if (pose.projection === 'orthographic') return pose
  const { minX, maxX, minZ, maxZ } = sheetRect(view)
  const nearest = (CLEAR_OF_THE_FADE * Math.max(((maxX - minX) * stage.height) / stage.width, maxZ - minZ)) / (2 * Math.tan((LENS / 2) * RADIANS) * FADES_AT)
  const heights = layerHeights(view, view.settings.layerSpacing)
  const storeys = storeyRuns(view.layers).map((run) => run.filter((layer) => layer.visible)).filter((run) => run.length > 0)
  const down = awayFrom(pose).y
  const back = storeys.slice(1).reverse().flatMap((run, rank) => run.map((layer) => nearest / LATER_EACH_STOREY ** rank - (pose.target[1] - (heights.get(layer.id) ?? 0)) / down))
  const own = Math.hypot(...pose.position.map((at, axis) => at - pose.target[axis]))
  const further = back.reduce((most, one) => Math.max(most, one / own), 1)
  return { ...pose, position: pose.position.map((at, axis) => pose.target[axis] + (at - pose.target[axis]) * further) as CameraPose['position'] }
}

/** How often the way back is halved until the names of the layers are just whole. */
const HALVES = 16

/** The usual camera as the stage takes it back, a little, until the name of each layer is whole on it (`namesWholeScale` of src/scene/stage/rig/framing.ts). */
function namesWhole(view: ArchDocument, pose: CameraPose, stage: FittedPicture['stage']): CameraPose {
  const sheets = sheetsShown(view)
  const at = (scale: number): CameraPose => ({ ...pose, position: pose.position.map((own, axis) => pose.target[axis] + (own - pose.target[axis]) / scale) as CameraPose['position'] })
  const cut = (scale: number): boolean => {
    const eye = eyeFrom(at(scale), stage)
    return eye !== null && namesBeside(sheets, view.settings.layerFontSize, eye, axesFrom(pose)).some((plate) =>
      plate.some((corner) => {
        const seen = eye.seen(corner)
        return !seen || seen.x < 0 || seen.y < 0 || seen.x > stage.width || seen.y > stage.height
      }),
    )
  }
  if (pose.projection === 'orthographic' || !cut(1)) return pose
  let [whole, cutAt] = [NAMES_BACK_OFF, 1]
  for (let i = 0; i < HALVES && !cut(whole); i++) {
    const between = Math.sqrt(whole * cutAt)
    if (!cut(between)) whole = between
    else cutAt = between
  }
  return at(whole)
}

/** The corners of the shapes that show, of their names and of the words beside bars, and the ways of the connectors. */
const placesHeld = ({ shapes, names, ways, words }: OnStage): Vec3[] => [
  ...shapes.flatMap(({ min, max }) => [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => ({ x, y, z }))))),
  ...names.flatMap(({ corners, y }) => corners.map(({ x, z }) => ({ x, y, z }))),
  ...ways,
  ...words,
]

/** A picture of the whole diagram as its own frame shows it, in pixels of the stage that it is taken of. */
export interface PictureSeen {
  eye: Eye
  layerNames: Array<Array<{ x: number; y: number }>>
}

/** What a picture of the whole diagram shows that this camera takes on a stage of that size: fitted to all that it holds, wherever the stage shows it. */
export function pictureSeen(view: ArchDocument, pose: CameraPose, stage: FittedPicture['stage'], shown: OnStage): PictureSeen | null {
  const fit = fitted(view, { ...stage, stage, layerNames: true }, pose, shown)
  if (!fit) return null
  const { eye, times, middle } = fit
  const seen: Eye['seen'] = (place) => {
    const at = eye.seen(place)
    return at && { x: stage.width / 2 + (at.x - middle.x) * times, y: stage.height / 2 + (at.y - middle.y) * times, scale: at.scale * times }
  }
  return { eye: { seen, toward: eye.toward }, layerNames: fit.layerNames.map((plate) => plate.flatMap((at) => seen(at) ?? [])) }
}

/** From where the cameras look that every diagram has (`PRESETS` of src/scene/stage/Rig.ts). */
const LOOKS = { iso: USUAL, top: { round: 0, up: 90 }, front: { round: 0, up: 0 }, side: { round: 90, up: 0 } }

/**
 * The camera that a picture of the whole diagram is asked with, as the page has it: a saved view by its name or id, or
 * one that every diagram has, with the projection that was asked. Null where no camera has that name and where nothing
 * is shown.
 */
export function poseOfCamera(view: ArchDocument, camera: string, projection: Projection | undefined, stage: FittedPicture['stage']): CameraPose | null {
  const wanted = camera.trim().toLowerCase()
  const saved = view.views.find(({ id, name }) => id === camera || name.trim().toLowerCase() === wanted)?.pose
  if (saved) return { ...saved, projection: projection ?? saved.projection }
  const look = Object.hasOwn(LOOKS, wanted) ? LOOKS[wanted as keyof typeof LOOKS] : null
  return look && cameraIn3d({ ...view, views: [] }, onStage(view), stage, { ...look, projection: projection ?? USUAL.projection })
}

/** How large a picture of the whole diagram in 3D draws it from `pose`, or from the usual view where none is given. Null where nothing is shown. */
export function fittedScale(view: ArchDocument, picture: FittedPicture, pose?: CameraPose): ScaleAt | null {
  const fit = fitted(view, picture, pose)
  return fit && ((at) => (fit.eye.seen(at)?.scale ?? Infinity) * fit.times)
}

/**
 * How high a picture of the whole diagram in 3D is for its width where it has no empty bands, as a part of that width:
 * the height of all that it is fitted to over the breadth of it. `shown`: with the ways of the connectors, where they
 * are known. `also`: what needs its room in the picture beside that, on both sides of the middle, at so many pixels a
 * unit. Null where nothing is shown.
 */
export function shapeOfPicture(view: ArchDocument, { width, stage, layerNames }: Omit<FittedPicture, 'height'>, pose: CameraPose | undefined, shown: OnStage, also: (scale: number) => readonly Vec3[]): number | null {
  const fitAt = (height: number): Fit | null => fitted(view, { width, height, stage, layerNames }, pose, shown)
  const first = fitAt((width * stage.height) / stage.width)
  // From how near a saved view can take the picture goes by its height as well.
  const fit = first && fitAt((width * first.size.height) / first.size.width)
  if (!fit) return null
  const { eye, middle, size } = fit
  const larger = (width * (1 - FIT_MARGIN)) / size.width
  const scale = leastAndMost(shown.shapes.flatMap(({ min, max }) => eye.seen({ x: (min.x + max.x) / 2, y: min.y, z: (min.z + max.z) / 2 })?.scale ?? [])).least * larger
  const room = also(scale).reduce((most, at) => Math.max(most, 2 * Math.abs((eye.seen(at)?.y ?? middle.y) - middle.y)), 0)
  return Math.max(size.height, room) / size.width
}

/**
 * How many times as large as a picture of the size of its stage (`pictureSeen`) this one draws the diagram from the same
 * camera: a file of another size or shape is that picture, fitted into it. Null where nothing is shown.
 */
export function timesOfStage(view: ArchDocument, picture: FittedPicture, pose: CameraPose): number | null {
  if (picture.width === picture.stage.width && picture.height === picture.stage.height && picture.layerNames) return 1
  const shown = onStage(view)
  const [own, asStage] = [picture, { ...picture, ...picture.stage }].map((one) => fitted(view, one, pose, shown))
  return own && asStage && own.times / asStage.times
}
