import * as THREE from 'three'
import { boxAround, shapeBoxes } from '../model/geometry'
import type { Box3 } from '../model/geometry'
import type { ArchDocument, CameraPose } from '../model/types'
import { apartOnStage } from '../store/apartOnStage'
import { useDoc } from '../store/docStore'
import { bridge } from './bridge'
import { boxCorners } from './stage/bounds'
import { FULL_TAN } from './stage/constants'
import { distanceForScale, poseToView, viewBasis } from './stage/math'
import type { Viewport } from './stage/math'
import { shapesOnStage } from './stage/rig/framing'

/**
 * WHETHER A SAVED VIEW WOULD SHOW ANYTHING OF THE DIAGRAM ON THE STAGE.
 *
 * A saved view is a camera's place, and an operation or a file may put that place anywhere a pose may be:
 * millions of units from every shape, or at an end of the zoom. A diagram that is shown from such a view by
 * itself (its start view) is an empty stage or a speck, and nothing says why. So a view is asked here before it
 * is shown unasked: it shows the diagram where a shape of it would meet the stage, and where the whole of it
 * would not be drawn as a speck.
 *
 * Reckoned as the rig draws a pose: read into view terms by `poseToView`, which holds the zoom to its two ends,
 * through the 3D lens for a pose in perspective and through none for any other (the flat view among them). A
 * view that shows one shape close, or the diagram from below, shows it: that is a person's to choose.
 */

/**
 * Under this many pixels on its longer side a whole diagram is a speck. A person may keep a view of a small
 * diagram from far, as they may keep a close one: at the least zoom of the wheel, 2 %, this is a diagram 800
 * units long.
 */
export const LEAST_DRAWN = 16

/**
 * A corner as a view draws it: how far across and up it lies from the middle of the picture, and how far the
 * picture reaches up from its middle at the corner's depth, all in world units. Behind the eye of a lens the
 * reach is nothing or less.
 */
interface Seen {
  across: number
  up: number
  reach: number
}

/** The sides of a picture that a box may lie wholly past: right, left, above, below, and behind the eye of a lens. */
function sidesOf(aspect: number): Array<(corner: Seen) => boolean> {
  return [
    (corner) => corner.across > corner.reach * aspect,
    (corner) => -corner.across > corner.reach * aspect,
    (corner) => corner.up > corner.reach,
    (corner) => -corner.up > corner.reach,
    (corner) => corner.reach <= 0,
  ]
}

/** How many pixels of the stage a set of corners spans, all of them before the eye: the longer of across and up. */
function drawnSpan(corners: readonly Seen[], viewport: Viewport): number {
  const span = (of: 'across' | 'up'): number => {
    const pixels = corners.map((corner) => (corner[of] / corner.reach) * (viewport.height / 2))
    return Math.max(...pixels) - Math.min(...pixels)
  }
  return Math.max(span('across'), span('up'))
}

/**
 * True where the stage, `viewport` large, would show something of `doc`'s open diagram from `pose`: a shape that
 * is on the stage (`shapesOnStage`, what "fit" frames) meets the picture by its own box, and the box around all
 * of them is drawn `LEAST_DRAWN` pixels long or more. True as well where there is nothing to hold the view
 * against: a diagram with no shape on the stage, a stage that has no size yet.
 */
export function poseShowsDiagram(pose: CameraPose, doc: ArchDocument, viewport: Viewport): boolean {
  const shapes = shapesOnStage(doc)
  if (shapes.length === 0 || viewport.width < 8 || viewport.height < 8) return true
  const view = poseToView(pose, viewport.height)
  const { right, up, forward } = viewBasis(view.azimuth, view.polar)
  const lens = pose.projection === 'perspective'
  const eyeBack = lens ? distanceForScale(view.scale, viewport.height, FULL_TAN) : 0
  const from = new THREE.Vector3()
  const seen = (box: Box3): Seen[] =>
    boxCorners(box).map((corner) => {
      from.subVectors(corner, view.target)
      return { across: from.dot(right), up: from.dot(up), reach: lens ? (eyeBack + from.dot(forward)) * FULL_TAN : viewport.height / (2 * view.scale) }
    })
  const sides = sidesOf(viewport.width / viewport.height)
  // The boxes of all in one asking: the model asks the layers' heights once for them, and not once a shape.
  const boxes = shapeBoxes(doc, shapes.map((id) => doc.nodes[id]))
  // Each shape by its own box: the box around several has corners where none of them is.
  const met = boxes.some((box) => {
    const corners = seen(box)
    return !sides.some((past) => corners.every(past))
  })
  if (!met) return false
  // A diagram that reaches behind the eye is all around it, and no speck.
  const whole = seen(boxAround(boxes))
  return whole.some((corner) => corner.reach <= 0) || drawnSpan(whole, viewport) >= LEAST_DRAWN
}

/**
 * True where the stage, as large as it is now, would show something of the diagram on it from `pose`, and while
 * the stage has no size yet to reckon that by. The one question of whoever is about to show a saved view
 * unasked, or at an agent's word: a start view inside a shape, a drawing's own, a view that an action names.
 */
export function stageShowsFrom(pose: CameraPose): boolean {
  const size = bridge.root?.size
  return !size || poseShowsDiagram(pose, apartOnStage(useDoc.getState().doc), size)
}
