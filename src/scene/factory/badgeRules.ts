import { rotateLocal } from '../../model/geometry'
import type { ID, NodeItem } from '../../model/types'
import { DOT_OFFSET_PX, DOT_RADIUS_PX } from '../interaction/dots'
import { footprintSouth, nameOnStage } from '../nodes/labelLayout'
import type { Box } from './plateLayout'

/**
 * Where the line under a shape stands and which lines give way (docs/design/ai-factory-spec.md, 6.2 to 6.4):
 * the pure part of what a shape shows. World units in a shape's own frame, pixels of the stage (y down) for
 * everything on screen; no three.js and no DOM.
 */

/** From the south of a shape, or of the name that lies under it, to the top of its line: pixels of the stage. */
export const BADGE_UNDER = 6
/** The most lines of shapes on screen at once (6.4). */
export const BADGES_MOST = 60
/**
 * A line nearer than this to another text of the run (the caption, a plate, the legend plate) lies on it: pixels
 * of the stage. Two lines lie on each other only where the words of one would be covered (`BadgeAsk.rim`): two
 * that touch, or that meet by the empty rim of their washes, still read as two.
 */
export const BADGE_APART = 2
/**
 * How far a connection dot reaches from its middle, in pixels of the stage: its disc and the ring of the
 * background round it (`HALO_PX` of `interaction/view/ConnectionDots.tsx`).
 */
export const DOT_REACH = DOT_RADIUS_PX + 1.75
/**
 * From the south of a shape, or of the name that lies under it, to the top of its line while the shape shows
 * its connection dots, seen from straight above: the middle of the south dot is `DOT_OFFSET_PX` under that very
 * edge, which is the middle of a line hung `BADGE_UNDER` under it. The line hangs clear of the dot (`clearOfDots`).
 */
export const BADGE_UNDER_DOTS = Math.ceil(DOT_OFFSET_PX + DOT_REACH)
/** A kept line that would cover the words of a nearer kept line hangs under it: this many lines lower at the most. */
export const KEPT_ROWS = 3

/**
 * The point a shape's line hangs from, counted from the middle of the shape on the stage: the south end of its
 * name where the name lies under it (level under the south of the stage, however the shape is rotated), and
 * otherwise the middle of the south of its footprint, which turns with the shape. The line is centred on this
 * point and its top is `BADGE_UNDER` pixels under it on screen.
 *
 * `nameLies`: false while names stand up and face the camera (a low view in 3D), where a name that is
 * otherwise under its shape floats above it (the rule of `NodeLabel.tsx`: it is the view that lifts a caption,
 * not the diagram's "labels face the camera"). A name on the face or in the corner is never under the shape.
 */
export function badgeSpot(node: NodeItem, nameLies = true): { x: number; z: number } {
  const name = nameLies ? nameOnStage(node) : null
  return name ? { x: 0, z: name.bottom } : rotateLocal(node, 0, footprintSouth(node))
}

/**
 * The points of a shape and of its name that its line stands under on screen, counted from the middle of the
 * shape on the stage: the four corners of its footprint as it stands (its south side as far as the footprint
 * goes, `footprintSouth`) and, where the name lies under the shape, the two south corners of the name, which
 * lies level. Under whichever of them is seen lowest
 * (`pinUnder`), the line lies on neither its shape nor its name from any side the camera looks from.
 *
 * `step`: how far south of where it rests the name lies, in the drawing's units. The name of a shape that is lit
 * in front of a room steps out of the way of the shape's ring (`nameStep` of scene/nodes/nameStep.ts): its two
 * corners are where the name is, so the line hangs under the name and never on it.
 */
export function badgeClears(node: NodeItem, nameLies = true, step = 0): Array<{ x: number; z: number }> {
  const east = node.size.width / 2
  const north = -node.size.depth / 2
  const south = footprintSouth(node)
  const points = [
    rotateLocal(node, -east, north),
    rotateLocal(node, east, north),
    rotateLocal(node, east, south),
    rotateLocal(node, -east, south),
  ]
  const name = nameLies ? nameOnStage(node) : null
  if (name) points.push({ x: -name.halfWidth, z: name.bottom + step }, { x: name.halfWidth, z: name.bottom + step })
  return points
}

/**
 * Where a line's pin is on the stage, from where points of the diagram are seen: the spot the line hangs from
 * (`badgeSpot`) and the points it stands under (`badgeClears`). Under the spot, and as low as the lowest of the
 * points. Seen from straight above an upright shape, the south of its name (or of its footprint) is the lowest
 * and level with the spot: this is the spot itself. In a turned 3D view one end of a name is lower on screen
 * than its middle, and with the camera on the far side of a shape, or a shape turned half round, it is the
 * shape's north that is lowest: a line hung from the spot alone would lie on the name, or on the shape. A point
 * that is not seen (behind the camera) is left out.
 */
export function pinUnder(spot: { x: number; y: number }, clears: ReadonlyArray<{ x: number; y: number } | null>): { x: number; y: number } {
  let y = spot.y
  for (const point of clears) if (point && point.y > y) y = point.y
  return { x: spot.x, y }
}

/**
 * The point a shape's mark stands at, in the shape's own frame: its north-east corner (on its top). The mark's
 * middle is on it, but for a shape with a diagram inside, whose chip lies in that corner (`markBox`).
 */
export function markSpot(node: Pick<NodeItem, 'size'>): { x: number; z: number } {
  return { x: node.size.width / 2, z: -node.size.depth / 2 }
}

/**
 * The box a line takes on the stage: centred under where its pin is seen, `BADGE_UNDER` pixels below it, and
 * on whole pixels: words drawn between two pixels are soft.
 */
export function badgeBox(pin: { x: number; y: number }, size: { width: number; height: number }): Box {
  return { x: Math.round(pin.x - size.width / 2), y: Math.round(pin.y + BADGE_UNDER), width: size.width, height: size.height }
}

/**
 * The box of a line that hangs clear of its shape's connection dots as they are seen: moved down, and never
 * sideways, until it lies on none of them. A shape that is selected or pointed at shows its dots at those very
 * moments it shows its line (6.3), and the south one stands where the line would: its words are to be read.
 * A dot that is not seen (behind the camera) is left out. Whole pixels stay whole.
 *
 * `aside`: the line has no room under the dots (a bar of the interface stands there: the selection's own
 * toolbar, when it has gone under the shape for want of room above it). It then stays on its row and stands
 * beside the dot, to the right of it, as words stand beside a bullet.
 */
export function clearOfDots(box: Box, dots: ReadonlyArray<{ x: number; y: number } | null>, reach = DOT_REACH, aside = false): Box {
  let { x, y } = box
  const seen = dots.filter((dot): dot is { x: number; y: number } => dot !== null).sort((a, b) => (aside ? a.x - b.x : a.y - b.y))
  // The first on its way first: what the line is moved past may bring it onto a dot that is further on.
  for (const dot of seen) {
    if (dot.x + reach <= x || dot.x - reach >= x + box.width) continue
    if (dot.y + reach <= y || dot.y - reach >= y + box.height) continue
    if (aside) x = Math.ceil(dot.x + reach)
    else y = Math.ceil(dot.y + reach)
  }
  return x === box.x && y === box.y ? box : { x, y, width: box.width, height: box.height }
}

/**
 * The box a mark takes on the stage, on whole pixels as a line is: its middle on the corner as it is seen.
 * `outside`: the shape has a diagram inside, and the chip that opens it lies in that same corner of its top
 * (`src/scene/nodes/badgeLayout.ts`): the mark then stands just outside the corner, its lower left on it, so
 * that neither covers the other.
 */
export function markBox(corner: { x: number; y: number }, side: number, outside = false): Box {
  if (outside) return { x: Math.round(corner.x), y: Math.round(corner.y - side), width: side, height: side }
  return { x: Math.round(corner.x - side / 2), y: Math.round(corner.y - side / 2), width: side, height: side }
}

/** True when two boxes lie on each other, or nearer than `apart`. */
export function liesOn(a: Box, b: Box, apart = 0): boolean {
  return a.x < b.x + b.width + apart && a.x + a.width + apart > b.x && a.y < b.y + b.height + apart && a.y + a.height + apart > b.y
}

/** A shape's line as the stage would draw it. */
export interface BadgeAsk {
  id: ID
  /** Where it would stand. */
  box: Box
  /** Its distance from the camera. */
  depth: number
  /** Its shape is lit while others are stepped back, is selected or is pointed at: it never gives way. */
  kept: boolean
  /**
   * How far inside its box its words begin, on every side: the wash of a line of numbers is wider and taller
   * than its words. Two lines lie on each other when their boxes overlap by more than the smaller rim of the
   * two both ways, which is where one would cover words of the other. Absent: 0, a chip is its whole box.
   */
  rim?: number
}

/** True when one of two lines would cover words of the other: their boxes overlap by more than the smaller rim. */
function coversWords(a: BadgeAsk, b: BadgeAsk): boolean {
  return liesOn(a.box, b.box, -Math.max(0, Math.min(a.rim ?? 0, b.rim ?? 0)))
}

/**
 * Where the kept lines stand among themselves. A kept line never gives way (6.4 lets only the lines of shapes
 * that are neither lit, selected nor pointed at go), and no two texts may overlap: of two kept lines one of
 * which would cover words of the other, the farther from the camera hangs a line lower, under the nearer one,
 * and lower again while it still covers a kept line that stands, `KEPT_ROWS` lines at the most. One that finds
 * no free row stays where it was. Two at the same distance (the flat view) are told apart by the order they
 * were given in: the earlier keeps its place. The answer is the boxes that moved.
 */
export function keptApart(badges: readonly BadgeAsk[]): Map<ID, Box> {
  const moved = new Map<ID, Box>()
  const kept = badges
    .map((badge, index) => ({ badge, index }))
    .filter(({ badge }) => badge.kept)
    // To a thousandth of a unit: on one layer of the flat view every line is as far as the next, to the last bits.
    .sort((a, b) => Math.round(a.badge.depth * 1000) - Math.round(b.badge.depth * 1000) || a.index - b.index)
  const standing: BadgeAsk[] = []
  for (const { badge } of kept) {
    let placed = badge
    for (let row = 0; row <= KEPT_ROWS; row++) {
      const tried = row === 0 ? badge : { ...badge, box: { ...badge.box, y: badge.box.y + row * badge.box.height } }
      if (standing.some((other) => coversWords(tried, other))) continue
      placed = tried
      break
    }
    if (placed !== badge) moved.set(badge.id, placed.box)
    standing.push(placed)
  }
  return moved
}

/**
 * Which of the lines are drawn (6.4, the paragraph under the table). A kept line always stays. Of the others:
 * one that lies on a taken box (the caption, a plate, the legend plate: nearer than `BADGE_APART`) or on a kept
 * line goes; of two that lie on each other the farther from the camera goes; and past `most` on screen, kept
 * ones counted, the farthest go. Two at the same distance are told apart by the order they were given in: the
 * earlier stays.
 */
export function badgesToDraw(badges: readonly BadgeAsk[], taken: readonly Box[], most = BADGES_MOST): Set<ID> {
  const drawn = new Set<ID>()
  const kept: BadgeAsk[] = []
  for (const badge of badges) {
    if (!badge.kept) continue
    drawn.add(badge.id)
    kept.push(badge)
  }
  const others = badges
    .map((badge, index) => ({ badge, index }))
    .filter(({ badge }) => !badge.kept && !drawn.has(badge.id))
    .sort((a, b) => a.badge.depth - b.badge.depth || a.index - b.index)
  const standing: BadgeAsk[] = []
  for (const { badge } of others) {
    if (drawn.size >= most) break
    if (taken.some((other) => liesOn(badge.box, other, BADGE_APART))) continue
    if (kept.some((other) => coversWords(badge, other))) continue
    // Nearest first: whatever it lies on by now is nearer to the camera, so it is the farther of the two.
    if (standing.some((other) => coversWords(badge, other))) continue
    drawn.add(badge.id)
    standing.push(badge)
  }
  return drawn
}
