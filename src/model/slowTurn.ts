import type { CameraPose } from './types'

/**
 * The slow turn that a diagram may open with (`SavedView.slowTurn`, model/startView.ts): how a camera is turned
 * about an upright line, and the reckoning of the turn. The camera goes once round the point that the start view
 * looks at, clockwise seen from above, and then stands at the start view again. The file loads no other: the
 * stage and the maker of films both read it.
 */

/** Radians in a degree. */
const DEG2RAD = Math.PI / 180

/**
 * The pose turned about the vertical axis through `pivot`, a point of the ground plan: the camera and the point
 * it looks at go round together, so the view keeps its height, its tilt and its distance, and at 0 degrees it is
 * the pose itself. Positive degrees move the camera clockwise seen from above, the same sense as a shape's
 * `rotation`.
 */
export function orbitPoseAbout(pose: CameraPose, pivot: { x: number; z: number }, degrees: number): CameraPose {
  const angle = degrees * DEG2RAD
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const about = (point: readonly number[]): [number, number, number] => {
    const dx = point[0] - pivot.x
    const dz = point[2] - pivot.z
    return [pivot.x + dx * cos - dz * sin, point[1], pivot.z + dx * sin + dz * cos]
  }
  return { ...pose, position: about(pose.position), target: about(pose.target) }
}

/** The pose turned about the vertical axis through its own target. */
export function orbitPose(pose: CameraPose, degrees: number): CameraPose {
  return orbitPoseAbout(pose, { x: pose.target[0], z: pose.target[2] }, degrees)
}

/** Degrees that the camera turns in a second. */
const DEGREES_A_SECOND = 6
/** Degrees of the whole turn: once round. */
const WHOLE_TURN = 360
/** The most seconds that one frame counts for: a slow stage turns slower and never leaps. */
const LONGEST_FRAME = 0.1

/** The degrees turned once a frame of `seconds` has followed `degrees`: never past the whole turn. */
export function turnedAfter(degrees: number, seconds: number): number {
  const counted = seconds > 0 ? Math.min(LONGEST_FRAME, seconds) : 0
  return Math.min(WHOLE_TURN, degrees + DEGREES_A_SECOND * counted)
}

/** Whether the turn is over: the camera has gone once round. */
export function turnIsOver(degrees: number): boolean {
  return degrees >= WHOLE_TURN
}

/**
 * The camera of the turn after `degrees`: the start view turned about the point it looks at, and the start view
 * itself, to the number, once the turn is over.
 */
export function poseOfTurn(start: CameraPose, degrees: number): CameraPose {
  return turnIsOver(degrees) ? start : orbitPose(start, degrees)
}
