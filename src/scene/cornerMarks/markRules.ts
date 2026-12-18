import type { Corner } from '../../cornerMark/worn'
import { outlineHeight } from '../../geometry/shapes3d'
import type { ShapeKind, Size3, Vec3 } from '../../model/types'
import { GLYPH_FROM_PIXELS, glyphStrength } from '../factory/itemBuffers'
import { isSmall } from '../names/nameRules'
import { BADGE_LIFT, badgeSpot, CORNER_TOWARD, isRectangular } from '../nodes/badgeLayout'
import type { BadgeArt } from '../nodes/badgeLayout'

/**
 * Where the mark of a shape lies on the stage and how large it is drawn. Pure numbers: the graphics card does
 * the same for every mark at once (./markMesh.ts), and what is said here is what it does.
 *
 * A mark lies flat on a face of its shape, tucked into a corner of the top face where the face has that corner
 * and on the face near it where it has not, and is part of the shape: it turns, grows and fades with it. It is
 * as wide as a file draws it, a quarter of the shorter side of the shape within 14 and 20 units. Zoomed out it
 * grows from its corner so that it stays 14 pixels wide, over the middle of a shape that is small on the
 * screen, and no wider than its room: the shorter side of its shape, on its face. Where that room is under 14
 * pixels on the screen the mark is not drawn: it fades over the last pixel, and there is no dot.
 */

/** How wide a mark is: this share of the shorter side of its shape, within these limits, in units of the drawing. */
const MARK_SIZE = { share: 0.25, least: 14, most: 20 } as const
/** At its own size a mark is no wider than this share of the shorter side of its shape. */
const WIDEST_SHARE = 0.5
/** Between the edges of the face and the mark, as a share of the mark's width. */
const GAP_SHARE = 0.12
/** A mark is never drawn narrower than this many pixels of the stage: under that a form is a smudge, as a glyph of the work is. */
export const MARK_LEAST_PIXELS = GLYPH_FROM_PIXELS

/**
 * What a place among the marks shows: a mark on its plate, in the two tones of the stage and kept readable; or
 * a picture in its own colours, kept readable in the same way, that lies on the stage or stands up and faces
 * the camera with its foot where it would lie, or with its top there where it hangs (`hangs`).
 */
export const WEAR = { mark: 0, lying: 1, standing: 2 } as const
export type Wear = (typeof WEAR)[keyof typeof WEAR]

/** The seat of a mark, in the own frame of its shape. */
export interface MarkSeat {
  /** The point the mark is tucked into: its outer corner lies there, and it grows away from it. */
  x: number
  y: number
  z: number
  /** Toward which side that corner lies, east (1) or west (-1) and south (1) or north (-1). */
  towardX: 1 | -1
  towardZ: 1 | -1
  /** How wide the mark is, in units of the drawing. */
  across: number
  /** How wide it may grow. */
  room: number
}

/** How wide a mark is on a face of this size. */
function markAcross(face: Size3): number {
  const shorter = Math.max(0, Math.min(face.width, face.depth))
  return Math.min(shorter * WIDEST_SHARE, Math.max(MARK_SIZE.least, Math.min(MARK_SIZE.most, shorter * MARK_SIZE.share)))
}

/**
 * The seat of a mark at a corner of a shape. `art` is given for a shape made of artwork.
 *
 * A top face that reaches the corners of its footprint holds the mark in its corner. Any other face (a diamond,
 * a disc, the top of a can, the shoulders of a person, a picture) holds it where the chip of a diagram inside
 * would lie if that corner were its own (`badgeSpot`): on the face, as far toward the corner as the whole mark
 * fits, out of the middle. A face with no such place wears no mark: its seat has no room.
 */
export function seatOnStage(corner: Corner, kind: ShapeKind, size: Size3, art?: BadgeArt | null): MarkSeat {
  const toward = CORNER_TOWARD[corner]
  if (art || !isRectangular(kind)) {
    const spot = badgeSpot(kind, size, art, corner, (face) => markAcross(face) / 2)
    return {
      x: spot.x + toward.x * spot.half,
      y: spot.y,
      z: spot.z + toward.z * spot.half,
      towardX: toward.x,
      towardZ: toward.z,
      across: spot.half * 2,
      room: spot.pressable ? spot.room : 0,
    }
  }
  const across = markAcross(size)
  const gap = across * GAP_SHARE
  return {
    x: toward.x * (size.width / 2 - gap),
    y: outlineHeight(kind, size) + BADGE_LIFT,
    z: toward.z * (size.depth / 2 - gap),
    towardX: toward.x,
    towardZ: toward.z,
    across,
    // Zoomed far out it may grow from its corner over the middle, as far as the gap before the far edge.
    room: Math.max(across, Math.min(size.width, size.depth) - 2 * gap),
  }
}

/** What a shape tells its mark of itself, as it stands at this moment. */
export interface MarkStands {
  /** Where the shape stands. */
  x: number
  y: number
  z: number
  /** How it is turned, in radians, clockwise seen from above. */
  turn: number
  /** How many times its size it is drawn: less while it arrives or leaves. */
  growth: number
  /** How solid it is, 0 to 1. */
  solid: number
}

/**
 * True where a picture that stands hangs by its top from its seat. It stands before a title whose letters are
 * `letters` units high, on the foot of those letters. Where they are drawn under the floor of readable names
 * (`isSmall`) the title is read from its readable name, which hangs under the corner of its zone: the picture
 * hangs there on the row of that name. `letters` is 0 for a picture that stands before no title that a
 * readable name is drawn for: it never hangs.
 */
export function hangs(letters: number, pixelsPerUnit: number): boolean {
  return letters > 0 && isSmall(letters * pixelsPerUnit, letters)
}

/** A mark as it is seen: how wide in pixels of the stage, and how strongly it is drawn, 0 to 1. */
export interface MarkSeen {
  across: number
  strength: number
}

/** How a mark is seen where one unit of its shape covers `pixelsPerUnit` pixels of the stage. */
export function markSeen(seat: Pick<MarkSeat, 'across' | 'room'>, pixelsPerUnit: number): MarkSeen {
  const room = Math.max(0, seat.room * pixelsPerUnit)
  return { across: Math.min(room, Math.max(MARK_LEAST_PIXELS, seat.across * pixelsPerUnit)), strength: glyphStrength(room) }
}

/** The middle of a mark that is drawn `across` units wide, in the frame its shape stands in. */
export function markMiddle(seat: MarkSeat, stands: MarkStands, across: number): Vec3 {
  const x = seat.x - (seat.towardX * across) / 2
  const z = seat.z - (seat.towardZ * across) / 2
  const cos = Math.cos(stands.turn)
  const sin = Math.sin(stands.turn)
  return {
    x: stands.x + (x * cos - z * sin) * stands.growth,
    y: stands.y + seat.y * stands.growth,
    z: stands.z + (x * sin + z * cos) * stands.growth,
  }
}
