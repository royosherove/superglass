import type { Corner } from '../../cornerMark/worn'
import { bodyOutlines, outlineHeight } from '../../geometry/shapes3d'
import { CHIP_CORNER } from '../../cornerMark/insideChip'
import { inkFor, mix } from '../../model/colors'
import type { Color, ShapeKind, Size3, Vec2 } from '../../model/types'

/**
 * Where the "this shape opens into a diagram" badge sits, and how big it is, in a shape's local frame.
 *
 * The badge is a chip lying in the north-east corner of the top face (of a picture: of its bounds). It is
 * about the same size on every shape, so it reads as the same mark everywhere, and smaller only where the
 * shape is: it never takes more than a fixed share of the shorter side. Zoomed far out it grows to stay
 * findable, but only within its corner: the middle of a shape is never the chip's.
 *
 * A mark that a shape wears at another corner is seated by the same rule, turned to that corner (`badgeSpot`).
 */

/** Half the side of the chip on a shape with room to spare, in world units: at life size it is 22 pixels across. */
export const BADGE_HALF = 11
/** The chip is never wider than this share of the shape's shorter side. */
export const BADGE_SHARE = 0.34
/** Corner radius of the chip, as a fraction of half its side. */
export const BADGE_CORNER = CHIP_CORNER
/** How far the chip's rounded corners reach from its centre, in half-sides. */
const CORNER_REACH = (1 - BADGE_CORNER) * Math.SQRT2 + BADGE_CORNER
/** How far the chip is raised above the face it lies on: above the label and the picture. */
export const BADGE_LIFT = 0.9
/** The chip is drawn at least this many screen pixels across: zoomed far out it grows, so it can still be found and hit. */
export const BADGE_MIN_PIXELS = 20
/** How much it may grow, at most. */
export const BADGE_MAX_GROWTH = 3.2
/**
 * The middle of a shape is the shape's, however small the shape is on screen: a press there selects it and
 * drags it. Neither the chip nor the square the pointer lands on comes closer to the two lines through the
 * middle than this share of the shape's half-size.
 */
export const BADGE_MIDDLE_CLEAR = 0.15
/**
 * Where the corner of a face is far in (a diamond, a disc) a chip of the usual size would lie over the middle
 * of a small shape. There it is made smaller, step by step (each this share of the last), until it keeps out
 * of the middle…
 */
const BADGE_SHRINK = 0.92
/** …and no smaller than this half-side: a shape with no room even for that gets a mark that is not a button. */
export const BADGE_SMALLEST_HALF = 2.5
/** On a pipe the chip lies along the crown, on the middle line: there it takes at most this share of the tube's width. */
export const BADGE_PIPE_SHARE = 0.5
/** The pointer has a little more than the chip itself to land on: this many times the chip at its own size. */
export const BADGE_TARGET_SCALE = 1.3
/** And at least this many screen pixels across, where the chip's corner has the room. */
export const BADGE_TARGET_PIXELS = 32
/**
 * Where the middle of the shape leaves the square no room, the square reaches over the corner the chip is tucked
 * into instead: this many screen pixels past the chip's outer edge, and no further.
 */
export const BADGE_TARGET_BEYOND = 8

export interface BadgeSpot {
  /** Centre of the chip. */
  x: number
  y: number
  z: number
  /** Half the side of the chip. */
  half: number
  /**
   * The side of the largest square, tucked into the same corner as the chip, that keeps clear of the middle of
   * the shape (`BADGE_MIDDLE_CLEAR`): as far as the chip may grow and the pointer's square may reach. Never
   * less than the chip at its own size.
   */
  room: number
  /**
   * False where the shape has no room for a chip that keeps out of its middle: the chip is then only a mark,
   * with nothing for the pointer to land on, and a press there is a press on the shape like any other.
   */
  pressable: boolean
}

/** Half the side of the chip for a footprint. */
export function badgeHalf(size: Size3): number {
  const shorter = Math.max(0, Math.min(size.width, size.depth))
  return Math.min(BADGE_HALF, (shorter * BADGE_SHARE) / 2)
}

/**
 * How much bigger than its own size the chip is drawn when a world unit is `pixels` screen pixels: 1 unless the
 * view is zoomed so far out that the chip would be smaller than `BADGE_MIN_PIXELS`. It grows no further than
 * its room: on a shape that is small on screen the chip stays small, and the middle of the shape stays free.
 */
export function badgeGrowth(spot: Pick<BadgeSpot, 'half' | 'room'>, pixels: number): number {
  const { half, room } = spot
  if (!(half > 0) || !(pixels > 0) || !(room > 0)) return 1
  const most = Math.max(1, Math.min(BADGE_MAX_GROWTH, room / (half * 2)))
  return Math.max(1, Math.min(most, BADGE_MIN_PIXELS / (half * 2 * pixels)))
}

/** The square the pointer lands on, in half-sides of the chip as drawn. */
export interface BadgeTarget {
  /** Half the side of the square. */
  scale: number
  /** How far the square's centre lies from the chip's, toward the corner the chip is tucked into (`badgeAnchor`). */
  shift: number
}

/** The chip itself: what the pointer lands on where nothing can be worked out. */
const CHIP_ALONE: BadgeTarget = { scale: 1, shift: 0 }

/**
 * The square the pointer lands on, for a chip grown by `growth` when a world unit is `pixels` screen pixels. The
 * chip is a small thing to hit, so the pointer gets `BADGE_TARGET_PIXELS` across, and `BADGE_TARGET_SCALE` times
 * a chip at its own size where that is more, centred on the chip. Toward the middle of the shape the square keeps
 * to the chip's room, as the chip does: it never reaches the middle. What it cannot take there it takes over the
 * corner, `BADGE_TARGET_BEYOND` pixels past the chip at the most. It is never smaller than the chip as drawn.
 */
export function badgeTarget(spot: Pick<BadgeSpot, 'half' | 'room'>, growth: number, pixels: number): BadgeTarget {
  const { half, room } = spot
  if (!(half > 0) || !(growth > 0) || !(room > 0) || !(pixels > 0)) return CHIP_ALONE
  const drawn = half * growth
  const wanted = Math.max(drawn, half * BADGE_TARGET_SCALE, BADGE_TARGET_PIXELS / 2 / pixels)
  // From the chip's centre toward the middle: the chip's half-side, and then no more than its room.
  const towardMiddle = Math.min(wanted, Math.max(drawn, room - drawn))
  const overCorner = Math.min(wanted * 2 - towardMiddle, Math.max(half * BADGE_TARGET_SCALE, drawn + BADGE_TARGET_BEYOND / pixels))
  return { scale: (towardMiddle + overCorner) / 2 / drawn, shift: (overCorner - towardMiddle) / 2 / drawn }
}

/**
 * The side of the chip that stays put when it grows, as a direction in half-sides: the corner it is tucked
 * into, so that it grows into the shape and never out of it. On a pipe that is its east side.
 */
export function badgeAnchor(kind: ShapeKind): Vec2 {
  return kind === 'pipe' ? { x: 1, z: 0 } : { x: 1, z: -1 }
}

/** The chip as it is drawn: its centre in the shape's own frame, and half its side. */
export interface BadgeDrawn {
  x: number
  z: number
  half: number
}

/**
 * The chip at `spot` as it is drawn when a world unit is `pixels` screen pixels: grown (`badgeGrowth`) from the
 * corner it is tucked into (`badgeAnchor`). What keeps clear of the chip keeps clear of it as it is seen.
 */
export function badgeDrawn(kind: ShapeKind, spot: BadgeSpot, pixels: number): BadgeDrawn {
  const anchor = badgeAnchor(kind)
  const grown = spot.half * (badgeGrowth(spot, pixels) - 1)
  return { x: spot.x - anchor.x * grown, z: spot.z - anchor.z * grown, half: spot.half + grown }
}

/** Space between the chip and the edge of the face: clear of the rounded edge and the border. */
function badgeGap(half: number): number {
  return Math.max(1.5, Math.min(4, half * 0.45))
}

/** Kinds whose top face is an upright rectangle: the chip tucks squarely into the corner. */
export function isRectangular(kind: ShapeKind): boolean {
  return kind === 'box' || kind === 'roundedBox' || kind === 'note' || kind === 'image' || kind === 'zone' || kind === 'text'
}

/** Which way an outline runs: 1 where its inside is on the right of each side, -1 where it is on the left. */
function turnOf(outline: readonly Vec2[]): 1 | -1 {
  // Shoelace in (x, z): positive means clockwise on screen, which puts the inside on the right of each side.
  let area = 0
  for (let k = 0; k < outline.length; k++) {
    const a = outline[k]
    const b = outline[(k + 1) % outline.length]
    area += a.x * b.z - b.x * a.z
  }
  return area >= 0 ? 1 : -1
}

/**
 * The part of an outline's inside that is at least `distance` from every side: the outline cut by each side's
 * line moved in by that much. Exact for outlines without dents (every kind but the cloud, where it leaves out
 * some places that would do; none it gives is wrong). Empty when no place is that far inside.
 */
export function roomInside(outline: readonly Vec2[], distance: number): Vec2[] {
  const n = outline.length
  const turn = turnOf(outline)
  let room: Vec2[] = outline.slice()
  for (let k = 0; k < n && room.length > 0; k++) {
    const a = outline[k]
    const b = outline[(k + 1) % n]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 1e-9) continue
    const nx = (-(b.z - a.z) / length) * turn
    const nz = ((b.x - a.x) / length) * turn
    const depth = (p: Vec2) => (p.x - a.x) * nx + (p.z - a.z) * nz - distance
    const kept: Vec2[] = []
    for (let i = 0; i < room.length; i++) {
      const p = room[i]
      const q = room[(i + 1) % room.length]
      const dp = depth(p)
      const dq = depth(q)
      if (dp >= 0) kept.push(p)
      if (dp >= 0 !== dq >= 0) {
        const t = dp / (dp - dq)
        kept.push({ x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t })
      }
    }
    room = kept
  }
  return room
}

/** Toward which side of a shape each corner lies: east (1) or west (-1), and south (1) or north (-1). */
export const CORNER_TOWARD: Readonly<Record<Corner, { x: 1 | -1; z: 1 | -1 }>> = { 'top-right': { x: 1, z: -1 }, 'bottom-left': { x: -1, z: 1 } }

/**
 * The point of a region that is furthest toward a corner, the two directions weighed by `east` and `south`
 * (less than nought: toward west, toward north). Points that tie, like the two ends of a diamond's north-east
 * side, are averaged.
 */
function furthestToward(region: readonly Vec2[], east: number, south: number): Vec2 | null {
  let best = -Infinity
  for (const p of region) best = Math.max(best, p.x * east + p.z * south)
  let x = 0
  let z = 0
  let count = 0
  for (const p of region) {
    if (p.x * east + p.z * south < best - 1e-6) continue
    x += p.x
    z += p.z
    count++
  }
  return count > 0 ? { x: x / count, z: z / count } : null
}

/**
 * How far the chip may reach from the corner it is tucked into before it comes too near the middle of what it
 * lies on. `east` and `north` are how far the two edges of the chip that lie toward its corner (of the chip of
 * a diagram inside: its east and north edges) lie from that middle; `halfWidth` and `halfDepth` how far the
 * thing itself reaches from it.
 */
function roomFrom(east: number, north: number, halfWidth: number, halfDepth: number, half: number): number {
  return Math.max(half * 2, Math.min(east - halfWidth * BADGE_MIDDLE_CLEAR, north - halfDepth * BADGE_MIDDLE_CLEAR))
}

/**
 * Whether a chip of half-side `half` centred on (x, z) lies over the middle of what it is on: whether it
 * reaches, both ways at once, into the part round the centre that is `BADGE_MIDDLE_CLEAR` of the half-size.
 */
function overMiddle(x: number, z: number, half: number, halfWidth: number, halfDepth: number): boolean {
  return Math.abs(x) - half < halfWidth * BADGE_MIDDLE_CLEAR && Math.abs(z) - half < halfDepth * BADGE_MIDDLE_CLEAR
}

/** What a shape made of artwork adds to its kind and size: its outline (`nodeFootprint`) and how tall its relief stands. */
export interface BadgeArt {
  footprint: readonly Vec2[]
  top: number
}

/** A place on a face for a chip of half-side `half`. */
interface Tucked {
  x: number
  z: number
  half: number
}

/**
 * The place for a chip in a corner of a face: as far toward the corner as the whole chip, and a gap, lie inside
 * the outline of the face. `upright` is for a face that is an upright rectangle. Null where the face holds no
 * chip that keeps out of its middle, however small.
 */
function tuckedInto(outline: readonly Vec2[], upright: boolean, toward: Vec2, half: number, halfWidth: number, halfDepth: number): Tucked | null {
  // On a small shape whose corner is far in, a chip of the usual size would lie over the middle, and a press
  // in the middle of the shape would open its diagram. There the chip is smaller: as small as it takes.
  const least = Math.min(half, BADGE_SMALLEST_HALF)
  for (let side = half; side > 0 && side >= least; side *= BADGE_SHRINK) {
    // Where the chip's centre may be: far enough inside the face for the whole chip, and a gap, to fit.
    const room = roomInside(outline, (upright ? side : side * CORNER_REACH) + badgeGap(side))
    // An upright rectangle has a corner to tuck into. Other faces are judged by their own proportions, so that
    // a wide one does not pull the chip out to its east tip.
    const spot = upright ? furthestToward(room, toward.x, toward.z) : furthestToward(room, toward.x / halfWidth, toward.z / halfDepth)
    if (!spot || !Number.isFinite(spot.x) || !Number.isFinite(spot.z)) continue
    if (overMiddle(spot.x, spot.z, side, halfWidth, halfDepth)) continue
    return { x: spot.x, z: spot.z, half: side }
  }
  return null
}

/**
 * How wide a round mark may grow on a face, from the corner of the square it is drawn in, before it comes
 * nearer to a side of the face than half its own width. `mark` is the mark at its own size, on the face.
 */
function roomOnFace(outline: readonly Vec2[], toward: Vec2, mark: Tucked): number {
  const n = outline.length
  const turn = turnOf(outline)
  let room = Infinity
  for (let k = 0; k < n; k++) {
    const a = outline[k]
    const b = outline[(k + 1) % n]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 1e-9) continue
    const nx = (-(b.z - a.z) / length) * turn
    const nz = ((b.x - a.x) / length) * turn
    // How far the way into the face from this side leads toward the corner: the mark grows away from there.
    const along = toward.x * nx + toward.z * nz
    if (along <= -1 + 1e-9) continue
    const depth = (mark.x - a.x) * nx + (mark.z - a.z) * nz
    room = Math.min(room, (2 * (depth + mark.half * along)) / (1 + along))
  }
  return room
}

/**
 * Where the badge of a shape goes. `art` is given for a shape made of artwork.
 *
 * `corner` is the corner it is tucked into: the north-east for the chip of a diagram inside. A mark at another
 * corner is seated by the same rule turned to that corner, but for this: it lies on a face of the shape where
 * one is seen from above (the shoulders of a person, the picture itself where its outline holds it whole),
 * where the chip stands beside the head and over the corner of a picture; and it may grow further, for it is
 * no button. `halfOf` says half the side of what is seated, on a face of a size: the chip's own unless it is given.
 */
export function badgeSpot(
  kind: ShapeKind,
  size: Size3,
  art?: BadgeArt | null,
  corner: Corner = 'top-right',
  halfOf: (face: Size3) => number = badgeHalf,
): BadgeSpot {
  const toward = CORNER_TOWARD[corner]
  const onFace = corner !== 'top-right'
  const halfWidth = Math.max(0.5, size.width / 2)
  const halfDepth = Math.max(0.5, size.depth / 2)
  // A mark is no button: zoomed far out it may grow from its corner over the middle, as wide as the shorter
  // side of what it lies on.
  const spotOn = (x: number, y: number, z: number, half: number, wide: number, deep: number): BadgeSpot => ({
    x,
    y,
    z,
    half,
    room: onFace ? Math.max(half * 2, Math.min(wide, deep) * 2) : roomFrom(toward.x * x + half, toward.z * z + half, wide, deep, half),
    pressable: true,
  })
  const at = (x: number, y: number, z: number, half: number): BadgeSpot => spotOn(x, y, z, half, halfWidth, halfDepth)
  // And it grows on its face and no further: the chip of a diagram inside keeps the room it always had.
  const kept = (spot: BadgeSpot, face: readonly Vec2[]): BadgeSpot =>
    onFace ? { ...spot, room: Math.max(spot.half * 2, Math.min(spot.room, roomOnFace(face, toward, spot))) } : spot

  if (art) {
    // A picture has no corner of its own to tuck the chip into: its outline goes in and out, and the place
    // furthest toward north-east inside it is as often as not the middle of its face, on the very symbol that
    // says what the shape is. So the chip takes the north-east corner of the picture's bounds, as it does
    // beside a figure: over the tip of an antenna at worst. It lies level with the top of the relief, above
    // whatever stands in that corner.
    let west = Infinity
    let east = -Infinity
    let north = Infinity
    let south = -Infinity
    for (const p of art.footprint) {
      west = Math.min(west, p.x)
      east = Math.max(east, p.x)
      north = Math.min(north, p.z)
      south = Math.max(south, p.z)
    }
    if (!(east > west) || !(south > north)) {
      west = -halfWidth
      east = halfWidth
      north = -halfDepth
      south = halfDepth
    }
    // A picture is fitted into its shape, never stretched: the chip goes by the picture, its size and its
    // middle, not by the room the shape may have around it.
    const wide = (east - west) / 2
    const deep = (south - north) / 2
    const half = halfOf({ width: wide * 2, depth: deep * 2, height: size.height })
    const y = art.top + BADGE_LIFT
    // A mark lies on the picture where its outline holds it whole and out of the middle, and else where the
    // chip would: a mark made small enough for a picture that goes in and out would seldom be wide enough to draw.
    const on = onFace ? tuckedInto(art.footprint, false, toward, half, wide, deep) : null
    if (on && on.half === half) return kept(spotOn(on.x, y, on.z, on.half, wide, deep), art.footprint)
    if (onFace) return spotOn(west + half, y, south - half, half, wide, deep)
    return { x: east - half, y, z: north + half, half, room: roomFrom(wide, deep, wide, deep, half), pressable: true }
  }

  const half = halfOf(size)
  const gap = badgeGap(half)
  if (kind === 'pipe') {
    // The only flat-ish part of a lying tube is its crown: the chip sits on it, at the east end.
    const roundedEnd = Math.min(5, size.width * 0.05)
    const x = toward.x * (halfWidth - roundedEnd - gap - half)
    // The chip grows along the crown, both ways across it: what limits it there is the width of the tube. A
    // mark grows from its corner as far as the far side of the tube.
    const room = Math.max(half * 2, onFace ? halfDepth + half : Math.min(x + half - halfWidth * BADGE_MIDDLE_CLEAR, size.depth * BADGE_PIPE_SHARE))
    return { x, y: size.height + BADGE_LIFT, z: 0, half, room, pressable: true }
  }
  const y = outlineHeight(kind, size) + BADGE_LIFT
  if (kind === 'actor' || (!onFace && kind === 'person')) {
    // Figures have no face in that corner: the chip takes the corner of the footprint, beside the head. So
    // does a mark beside a standing figure, which covers its own plinth from above.
    return at(toward.x * (halfWidth - half), y, toward.z * (halfDepth - half), half)
  }

  // The face a badge lies on: of a person the shoulders, which are drawn after the head.
  const faces = bodyOutlines(kind, size.width, size.depth)
  const face = faces[faces.length - 1]
  const on = tuckedInto(face, isRectangular(kind), toward, half, halfWidth, halfDepth)
  if (on) return kept(at(on.x, y, on.z, on.half), face)
  // A shape too small or too thin to hold a chip anywhere but over its middle gets a mark there, and no button:
  // the middle of a shape is the shape's.
  return { ...at(0, y, 0, half), pressable: false }
}

export interface BadgeColors {
  /** The chip. */
  plate: Color
  /** Its rim and the mark on it. */
  mark: Color
}

/**
 * Colours that read on any shape: the chip is the ink that contrasts with what it lies on, tinted a little
 * toward the fill so it belongs to the shape, and the mark is the opposite ink. What it lies on is what the
 * shape's name is read against: the fill, or the scene background for a shape that is drawn on the sheet
 * (`onBackground`: `labelOnBackground(node)`, which knows that artwork may carry its name on its face).
 */
export function badgeColors(onBackground: boolean, fill: Color, background: Color): BadgeColors {
  const ink = inkFor(onBackground ? background : fill)
  return { plate: mix(ink, fill, 0.1), mark: inkFor(ink) }
}

/** A chip that is given the pointer ahead of a connector's reach is put this far in front of it. */
const CHIP_AHEAD = 0.01

/**
 * The editor's controls that are drawn over everything (selection handles, connection dots) are picked before
 * everything: they answer the pointer's ray from far in front of anything the ray can really meet
 * (handles/HitArea.tsx, interaction/view/ConnectionDots.tsx). Whatever answers from nearer than this is one of them.
 */
export const CONTROLS_AHEAD = -1e5

/** A chip that is given the pointer ahead of such a control is put this far in front of it. */
const CHIP_AHEAD_OF_CONTROL = 1

/**
 * How far along the pointer's ray the chip answers from. `own` is where the ray really meets it, `solid` the
 * nearest other solid thing on the ray (a shape), `reach` the nearest connector whose reach (the generous band
 * round its line) the ray passes through and `control` the front-most handle or connection dot whose reach it
 * passes through; Infinity for none. `onChip` says whether the ray meets the chip as it is drawn, not just the
 * little more the pointer has to land on.
 *
 * A chip that something solid hides stays where it is, behind it. Otherwise it is the front-most thing the
 * user can see under the pointer, and it comes before any connector's reach. On the chip as drawn it also
 * comes before the controls: they reach several pixels round a point that is as often as not the very corner
 * the chip is tucked into, and a small button that could be pressed only until its shape is selected would be
 * no button. The controls keep the rest of their reach, and the chip is drawn over them there (NodeBadge).
 */
export function chipDistance(own: number, solid: number, reach: number, control = Infinity, onChip = false): number {
  if (solid < own) return own
  if (control < own) return onChip ? control - CHIP_AHEAD_OF_CONTROL : own
  return Math.max(0, Math.min(own, reach - CHIP_AHEAD))
}

/** The hint of a chip: which diagram it opens, and the key that does the same for the selected shape. */
export function badgeHint(label: string, shortcut: string | undefined): string {
  const name = label.trim().replace(/\s+/g, ' ')
  const what = name === '' ? 'Open the diagram inside this shape' : `Open the diagram inside ${name}`
  return shortcut ? `${what} (${shortcut})` : what
}
