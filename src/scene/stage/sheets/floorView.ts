import { Vector3 } from 'three'
import type { Camera, OrthographicCamera } from 'three'
import { getRoutes } from '../../../geometry/routing'
import { basesOf, nodeBaseY } from '../../../model/geometry'
import type { ArchDocument, EdgeItem, NodeItem, Vec3 } from '../../../model/types'
import { getDoc } from '../../../store/docStore'
import { bridge } from '../../bridge'
import { behindFloors, floorsNow, hasFloor, hiddenByFloor, shownThrough } from './solid'

/**
 * What a floor hides from a camera, for whoever draws or picks something that the depth buffer does not hold
 * back: a plate that is drawn over everything (a connector's tags, a shape's line, a callout), a marquee, which
 * works from the document. Each asks about one point of the stage; with no solid sheet the answer is "no" at
 * once, so nothing changes for a drawing that has none.
 */

const eye = new Vector3()
const forward = new Vector3()
/** How far back along its view the eye of a camera with no perspective is taken to be. */
const BACK = 1e5

/** Where this camera sees a point of the stage from (the answer is in `eye`, which the next call uses again). */
function eyeOf(camera: Camera, x: number, y: number, z: number): Vector3 {
  if ((camera as OrthographicCamera).isOrthographicCamera === true) {
    // Every line of sight runs the way the camera looks: the eye of this point is straight back along it.
    camera.getWorldDirection(forward)
    eye.set(x - forward.x * BACK, y - forward.y * BACK, z - forward.z * BACK)
  } else {
    camera.getWorldPosition(eye)
  }
  return eye
}

/** True when a point of the stage (world coordinates) cannot be seen by this camera because a sheet that is a floor lies in front of it. */
export function pointUnderFloor(camera: Camera | null | undefined, x: number, y: number, z: number, doc: ArchDocument = getDoc()): boolean {
  if (!camera || !hasFloor(doc)) return false
  return hiddenByFloor(doc, eyeOf(camera, x, y, z), { x, y, z })
}

/**
 * How much of a point of the stage this camera sees through the sheets in front of it, 1 … 0: 1 with no solid
 * sheet between the two, 0 behind a floor (where `pointUnderFloor` says yes), under one sheet at 75% a quarter.
 */
export function pointThroughSheets(camera: Camera | null | undefined, x: number, y: number, z: number, doc: ArchDocument = getDoc()): number {
  if (!camera || !hasSolidSheet(doc)) return 1
  return shownThrough(doc, eyeOf(camera, x, y, z), { x, y, z })
}

/** True when a sheet of the drawing is at all solid: the quick answer for whoever asks every frame. */
function hasSolidSheet(doc: ArchDocument): boolean {
  return doc.settings.showLayerPlanes && doc.layers.some((layer) => (layer.solid ?? 0) > 0)
}

/** The same for the camera the stage is drawn with. */
export function hiddenOnStage(point: Vec3, doc: ArchDocument = getDoc()): boolean {
  return pointUnderFloor(bridge.root?.camera, point.x, point.y, point.z, doc)
}

/** True when a shape cannot be seen on the stage because a floor lies between it and the camera: asked of the middle of its foot, a hair up. */
export function nodeUnderFloor(doc: ArchDocument, node: NodeItem): boolean {
  return underFloorOf(doc)(node)
}

/** The answer for every shape where no camera looks or no sheet is a floor. */
const NONE_UNDER = (): boolean => false

/**
 * `nodeUnderFloor` for a walk over many shapes of `doc`: the camera, the floors and the layers' heights are
 * asked once, here, and each shape is held against them. For that walk alone, at this moment of the stage.
 */
export function underFloorOf(doc: ArchDocument): (node: NodeItem) => boolean {
  const camera = bridge.root?.camera
  const floors = camera ? floorsNow(doc) : []
  if (!camera || floors.length === 0) return NONE_UNDER
  const base = basesOf(doc)
  return (node) => {
    const foot = { x: node.position.x, y: base(node) + 1, z: node.position.z }
    return behindFloors(floors, eyeOf(camera, foot.x, foot.y, foot.z), foot)
  }
}

/**
 * How much of a shape shows on the stage through the sheets between it and the camera, 1 … 0, asked of the same
 * point as `nodeUnderFloor`: 1 with no solid sheet over it, 0 under a floor. The shape itself is drawn by this
 * number, every piece of it, and so is what is drawn over everything and belongs to it (its readable name).
 */
export function nodeThroughSheets(doc: ArchDocument, node: NodeItem): number {
  const camera = bridge.root?.camera
  // Before the foot is asked: it costs the heights of the layers, and with no solid sheet nothing reads it.
  if (!camera || !hasSolidSheet(doc)) return 1
  const foot = { x: node.position.x, y: nodeBaseY(doc, node) + 1, z: node.position.z }
  return shownThrough(doc, eyeOf(camera, foot.x, foot.y, foot.z), foot)
}

/**
 * How much of a connector's label shows through the sheets between it and the camera, 1 … 0, asked of the same
 * place as `edgeUnderFloor`: the label is drawn after the sheets, and shows as much as the shapes beside it do.
 */
export function edgeThroughSheets(doc: ArchDocument, edge: Pick<EdgeItem, 'id'>, camera: Camera | null | undefined = bridge.root?.camera): number {
  if (!camera || !hasSolidSheet(doc)) return 1
  const at = getRoutes(doc).get(edge.id)?.labelAt
  return at ? pointThroughSheets(camera, at.x, at.y, at.z, doc) : 1
}

/**
 * True when a connector cannot be seen on the stage because a floor lies between the place of its label and the
 * camera: the marquee's rule for a connector, for the keyboard's reach and for the selection a floor comes to hide.
 */
export function edgeUnderFloor(doc: ArchDocument, edge: Pick<EdgeItem, 'id'>): boolean {
  if (!hasFloor(doc)) return false
  const at = getRoutes(doc).get(edge.id)?.labelAt
  return !!at && hiddenOnStage(at, doc)
}
