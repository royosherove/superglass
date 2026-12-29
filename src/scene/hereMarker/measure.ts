import { Vector3 } from 'three'
import type { Camera, Group } from 'three'
import type { Box, Size } from '../../hereMarker/place'
import type { Vec3 } from '../../model/types'
import { seenAt } from '../breakpoints/BreakMarks'
import { EDGE_LABEL } from '../edges/look'
import { stageFrame } from '../factory/frame'
import { lineWidth } from '../names/nameRules'
import { fontVariant } from '../nodes/textFit'

const point = new Vector3()
const across = new Vector3()

/** Where on the stage a box is that the drawing says. */
export type OnStage = (box: Box) => Box

/**
 * That, while a film is drawn: its drawing says a box in pixels of the picture, and a picture of another shape than
 * the stage has a strip beside the stage, which is taken off here.
 */
export function fromPicture(stage: Size): OnStage {
  const [left, top] = [(stageFrame.width - stage.width) / 2, (stageFrame.height - stage.height) / 2]
  return (box) => ({ ...box, x: box.x - left, y: box.y - top })
}

/** That, at any other time: the drawing says it in pixels of the stage. */
export const asSaid: OnStage = (box) => box

/**
 * The box on the screen of points of the diagram, in pixels of the stage: of a shape's corners, the room the
 * shape takes; of one point, a box of no size at it. Null where a point is behind the camera: what is not
 * seen whole has no box to stand over.
 */
export function boxSeen(points: readonly Vec3[], root: Group, camera: Camera, stage: Size): Box | null {
  let left = Number.POSITIVE_INFINITY
  let top = Number.POSITIVE_INFINITY
  let right = Number.NEGATIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  for (const { x, y, z } of points) {
    const seen = seenAt(point.set(x, y, z), root, camera, stage.width, stage.height)
    if (!seen) return null
    left = Math.min(left, seen.x)
    top = Math.min(top, seen.y)
    right = Math.max(right, seen.x)
    bottom = Math.max(bottom, seen.y)
  }
  return points.length === 0 ? null : { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * The room the words on a connector take on the screen, RECKONED: the label says its room to nobody, so it is
 * worked out as the label is laid out (scene/edges/look.ts): the widest line by the label font's own table of
 * advances, the lines' height, the plate's padding, at the size a unit of the diagram has on the screen where
 * the label stands. The label faces the camera in 3D and lies flat under a camera that looks straight down:
 * upright on the screen either way. Null for a connector that says nothing, or one behind the camera.
 */
export function labelSeen(at: Vec3, words: string, fontSize: number, root: Group, camera: Camera, stage: Size): Box | null {
  const lines = words.split('\n')
  if (words.trim() === '') return null
  const middle = seenAt(point.set(at.x, at.y, at.z), root, camera, stage.width, stage.height)
  across.setFromMatrixColumn(camera.matrixWorld, 0)
  const beside = seenAt(point.set(at.x + across.x, at.y + across.y, at.z + across.z), root, camera, stage.width, stage.height)
  if (!middle || !beside) return null
  const unit = Math.hypot(beside.x - middle.x, beside.y - middle.y)
  const widest = Math.max(...lines.map((line) => lineWidth(line, fontSize, fontVariant(false, false))))
  const halfWidth = (widest / 2 + EDGE_LABEL.padX) * unit
  const halfHeight = ((lines.length * fontSize * EDGE_LABEL.lineHeight) / 2 + EDGE_LABEL.padY) * unit
  return { x: middle.x - halfWidth, y: middle.y - halfHeight, width: 2 * halfWidth, height: 2 * halfHeight }
}
