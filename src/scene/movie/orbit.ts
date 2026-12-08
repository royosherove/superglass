import type { CameraPose } from '../../model/types'

/**
 * An orbit about a pivot as a pure function: the one rule a movie's camera mark turns by (`then: 'orbit'`), and
 * the rule of the video export's `orbitPoseAbout` (orbit.test.ts holds the two to each other).
 */

/** Radians in a degree: a movie says its angles in degrees, the rig in radians. */
export const DEG = Math.PI / 180

/** A point of the ground plan: what an orbit turns round, on the upright axis through it. */
export interface Pivot {
  x: number
  z: number
}

/**
 * The pose turned about the upright axis through `pivot`: the camera and the point it looks at go round
 * together, so the view keeps its height, its tilt and its distance, and at 0 degrees it is the pose itself.
 * Positive degrees move the camera clockwise seen from above, the sense of a shape's `rotation`.
 */
export function turnedAbout(pose: CameraPose, pivot: Pivot, degrees: number): CameraPose {
  const cos = Math.cos(degrees * DEG)
  const sin = Math.sin(degrees * DEG)
  const about = (point: readonly number[]): [number, number, number] => {
    const dx = point[0] - pivot.x
    const dz = point[2] - pivot.z
    return [pivot.x + dx * cos - dz * sin, point[1], pivot.z + dx * sin + dz * cos]
  }
  return { ...pose, position: about(pose.position), target: about(pose.target) }
}

/** The degrees an orbit has turned after `seconds` at a steady `degreesPerSecond`: a film's orbit neither eases nor ends early. */
export function orbitDegrees(seconds: number, degreesPerSecond: number): number {
  return Math.max(0, seconds) * degreesPerSecond
}
