import { PerspectiveCamera, Vector3 } from 'three'
import { footprintBounds, nodeBaseY, nodeStandingHeight } from '../../model/geometry'
import type { ArchDocument, CameraPose, NodeItem } from '../../model/types'
import { FOV_DEG } from '../../scene/stage/constants'

/** The sums of a saved view over a stage, for the tests of the examples: where a point and a shape of a drawing are seen. */

export interface Stage {
  width: number
  height: number
}
export interface Point {
  x: number
  y: number
}

/** The stage of a window: what the rail and the side panel (348 px across) and the bars above and below (106 px) leave of it, as measured in the app. */
export const stageOf = (width: number, height: number): Stage => ({ width: width - 348, height: height - 106 })
/** The stage of a 1280 × 720 window, where every check of the specification's section 16 is done: 932 × 614. */
export const STAGE = stageOf(1280, 720)

/** The camera of a saved view over a stage: the lens of the 3D view, where the pose says. */
export function cameraOf(pose: CameraPose, stage: Stage = STAGE): PerspectiveCamera {
  const camera = new PerspectiveCamera(FOV_DEG, stage.width / stage.height, 1, 100_000)
  const [x, y, z] = pose.position
  const [tx, ty, tz] = pose.target
  camera.position.set(x, y, z)
  camera.lookAt(new Vector3(tx, ty, tz))
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}

/** Where a point of the drawing is seen on a stage, in pixels from its top left corner. */
export function seenOn(camera: PerspectiveCamera, x: number, y: number, z: number, stage: Stage = STAGE): Point {
  const seen = new Vector3(x, y, z).project(camera)
  return { x: (seen.x * 0.5 + 0.5) * stage.width, y: (0.5 - seen.y * 0.5) * stage.height }
}

/** The box a shape takes on a stage: round its footprint on its layer and at its top. */
export function boxOf(drawn: ArchDocument, node: NodeItem, camera: PerspectiveCamera, stage: Stage): Point[] {
  const { minX, maxX, minZ, maxZ } = footprintBounds(node)
  const base = nodeBaseY(drawn, node)
  const seen = [base, base + nodeStandingHeight(node)].flatMap((y) => [seenOn(camera, minX, y, minZ, stage), seenOn(camera, maxX, y, minZ, stage), seenOn(camera, maxX, y, maxZ, stage), seenOn(camera, minX, y, maxZ, stage)])
  const xs = seen.map((point) => point.x)
  const ys = seen.map((point) => point.y)
  return [
    { x: Math.min(...xs), y: Math.min(...ys) },
    { x: Math.max(...xs), y: Math.min(...ys) },
    { x: Math.max(...xs), y: Math.max(...ys) },
    { x: Math.min(...xs), y: Math.max(...ys) },
  ]
}
