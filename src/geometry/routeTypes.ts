import type { AnchorSide, ID, Vec3 } from '../model/types'
import type { BandCourse } from './sankeyBand'

/** A connector's route through world space, as computed by the router (`geometry/routing.ts`). */
export interface RoutedEdge {
  id: ID
  /** Corner points of the route in world space, from the source attach point to the target attach point (≥ 2). */
  points: Vec3[]
  /** The path actually drawn: `points` with corners rounded, densely sampled, in world space. */
  samples: Vec3[]
  /** Total length of the drawn path in world units. */
  length: number
  /** Point at fraction t (0..1) of the path's length. */
  pointAt: (t: number) => Vec3
  /** Unit tangent (direction of travel) at fraction t (0..1). */
  tangentAt: (t: number) => Vec3
  /** A good spot for the label, near the middle of the path. */
  labelAt: Vec3
  /** The sides actually used ('auto' resolved by the router). */
  sourceSide: Exclude<AnchorSide, 'auto'>
  targetSide: Exclude<AnchorSide, 'auto'>
  /**
   * For the band of a Sankey, whose route is the middle line of the band: how far the band reaches to each
   * side of that line, half its width. No other route says it.
   */
  reach?: number
  /** For the band of a Sankey that is drawn bent: its bend across the flow. No straight band and no other route says it. */
  bow?: number
  /** For the band of a Sankey that runs level, slant, level: that course. No band that is one S and no other route says it. */
  course?: BandCourse
}
