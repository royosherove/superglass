import type { Vec3 } from '../../model/types'
import { ROUND_POINTS } from './measures'

/** The upright round that holds a model at every angle of its turn, about the model's own origin. */
export interface Round {
  /** Its middle: the middle of the model's box. The upright axis of the turn goes through it. */
  middle: [number, number, number]
  /** How far from that axis its points stand. */
  radius: number
  height: number
  /** A ring of points at its foot and one at its head: the corners of the round. */
  points: Vec3[]
}

/**
 * The round of a model with those corners: as high as the model's box and so wide that the straight lines
 * between two neighbours of a ring pass outside the swing of the farthest corner. A model that turns about the
 * axis stays inside it, so the model is placed by its points and pressed on it, and neither changes as it turns.
 * The points of a ring stand where a cylinder of three with `ROUND_POINTS` sides has its corners.
 */
export function roundOf(corners: readonly Vec3[]): Round {
  const middleOf = (axis: keyof Vec3): number => (Math.min(...corners.map((corner) => corner[axis])) + Math.max(...corners.map((corner) => corner[axis]))) / 2
  const middle: Round['middle'] = [middleOf('x'), middleOf('y'), middleOf('z')]
  const foot = Math.min(...corners.map((corner) => corner.y))
  const head = Math.max(...corners.map((corner) => corner.y))
  const swing = Math.max(...corners.map((corner) => Math.hypot(corner.x - middle[0], corner.z - middle[2])))
  const radius = swing / Math.cos(Math.PI / ROUND_POINTS)
  const ring = (y: number): Vec3[] =>
    Array.from({ length: ROUND_POINTS }, (_, point) => {
      const angle = (2 * Math.PI * point) / ROUND_POINTS
      return { x: middle[0] + radius * Math.sin(angle), y, z: middle[2] + radius * Math.cos(angle) }
    })
  return { middle, radius, height: head - foot, points: [...ring(foot), ...ring(head)] }
}
