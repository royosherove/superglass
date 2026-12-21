import type { CompassSide } from '../../geometry/outline'
import { endAttachY, nodeBaseY, nodeStandingHeight, rotateLocal } from '../../model/geometry'
import type { ArchDocument, NodeItem, Vec3 } from '../../model/types'
import { attachmentPoint, SIDE_HOLDS, WALL_RISES } from '../handles/attach'
import type { Attachment } from '../handles/attach'
import { rayEntry } from '../handles/dropTarget'
import type { ScreenPoint } from './marquee'

/**
 * The nine places of a wall that hold a connector's end: three across the side (its two ends and its middle) by
 * three up the wall (the foot, half way up and the top). The rule that holds an end there is attach.ts; this
 * says where those places are in the scene and which of them an answer of that rule stands on, for the marks
 * that a wall shows while an end is carried over it (view/WallMarks.tsx). Pure: no camera, no store; the eye
 * is the direction in which it sees a point.
 */

/** A place of a wall as an end keeps it: its offset across the side and its rise up the wall. */
export interface PlaceHeld {
  offset: number
  rise: number
}

/** One of the nine places of a wall, with its point in the scene. */
export interface WallPlace extends PlaceHeld {
  point: Vec3
}

/** The nine places of a wall as an end keeps them: row by row from the foot up, and along the side in each row. */
export const WALL_PLACES: readonly PlaceHeld[] = WALL_RISES.flatMap((rise) => SIDE_HOLDS.map((offset) => ({ offset, rise })))

/**
 * The nine places of the wall along `side` of a shape, in the order of `WALL_PLACES`: across where an end at
 * that offset meets the outline as the shape stands (`attachmentPoint`), up where an end with that rise meets
 * the shape (`endAttachY`).
 */
export function wallPlaces(doc: ArchDocument, node: NodeItem, side: CompassSide): WallPlace[] {
  return WALL_PLACES.map(({ offset, rise }) => {
    const { x, z } = attachmentPoint(node, side, offset)
    return { offset, rise, point: { x, y: endAttachY(doc, node, { side, rise }), z } }
  })
}

/** True where a place is the one that `held` says. */
export function isPlace(place: PlaceHeld, held: PlaceHeld | null): boolean {
  return held !== null && place.offset === held.offset && place.rise === held.rise
}

/**
 * The wall that an answer of the rule puts an end on, and the place of its nine that the end stands on: the one
 * whose offset and rise the answer says, null where it stands between them. Null where the answer says no
 * height: over the middle of a shape, off a wall, on a dot, and on a shape that does not stand tall.
 */
export function wallOf(attachment: Attachment | undefined): { side: CompassSide; held: PlaceHeld | null } | null {
  if (!attachment || attachment.side === 'auto' || attachment.rise === undefined) return null
  const { side, offset, rise } = attachment
  const onPlace = SIDE_HOLDS.some((one) => one === offset) && WALL_RISES.some((one) => one === rise)
  return { side, held: onPlace ? { offset, rise } : null }
}

/** A mark of a wall as it is drawn, in screen pixels: a ring, smaller than a connection dot; the one that holds is a disc. */
export const WALL_MARK_PX = {
  /** The outer radius of a mark's ring. */
  ring: 3,
  /** The radius of the hole of the ring. */
  hole: 1.6,
  /** The radius of the disc of the mark that holds the end. */
  lit: 4.25,
  /** The width of the rim in the colour of the ground round a mark, which keeps it readable on a shape of any colour. */
  halo: 1.5,
} as const

/** Two marks whose middles are nearer than this on the screen touch: their rims of the ground meet. */
const TOUCH_PX = 2 * (WALL_MARK_PX.ring + WALL_MARK_PX.halo)

/** True where two of the marks that are up (`up[i]` for the mark seen at `seen[i]`, in pixels) would touch on the screen. */
export function marksTouch(seen: readonly ScreenPoint[], up: readonly boolean[]): boolean {
  return seen.some((a, i) => up[i] && seen.some((b, j) => j > i && up[j] && Math.hypot(a.x - b.x, a.y - b.y) < TOUCH_PX))
}

/** A place counts as in sight where the eye's line to it comes into the shape this near to it, on the plan (world units). */
const IN_SIGHT_SLACK = 0.5

/**
 * Which places of a wall of `node` the eye sees, one answer a place: those where its line to the place comes
 * into the shape over the place itself (`rayEntry`: through the wall there, or through the top face at its
 * edge), and not through another part of the shape first. A mark on
 * a place that the body hides would be drawn through the body: of a wall at the back, the places of its top
 * edge are in sight alone, and of a round shape those of the part that is turned to the eye. `sightTo` is the
 * direction in which the eye sees a point of the scene.
 */
export function placesInSight(doc: ArchDocument, node: NodeItem, places: readonly WallPlace[], sightTo: (point: Vec3) => Vec3): boolean[] {
  const base = nodeBaseY(doc, node)
  // The line is asked from well in front of the shape, whatever its size.
  const back = 2 * Math.hypot(node.size.width, node.size.depth, nodeStandingHeight(node)) + 1
  return places.map(({ point }) => {
    const direction = sightTo(point)
    const origin = { x: point.x - direction.x * back, y: point.y - direction.y * back, z: point.z - direction.z * back }
    const entry = rayEntry({ origin, direction }, node, base)
    if (!entry) return true
    const at = rotateLocal(node, entry.local.x, entry.local.z)
    return Math.hypot(node.position.x + at.x - point.x, node.position.z + at.z - point.z) <= IN_SIGHT_SLACK
  })
}

/**
 * Which of a wall's places are drawn as marks, one answer a place: those in sight (`placesInSight`), and where
 * the wall is seen so small that two of them would touch, the one that holds the end alone.
 */
export function marksDrawn(places: readonly WallPlace[], onScreen: readonly ScreenPoint[], view: { inSight: readonly boolean[]; held: PlaceHeld | null }): boolean[] {
  return marksTouch(onScreen, view.inSight) ? places.map((place, i) => view.inSight[i] && isPlace(place, view.held)) : [...view.inSight]
}
