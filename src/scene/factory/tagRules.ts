import type { ID } from '../../model/types'
import type { Box } from './plateLayout'

/**
 * Where the tags of a connector stand and which of them are drawn (docs/design/ai-factory-spec.md, 6.3 and
 * 6.4). A connector says at most two things of itself in small words: the outcome it asks for, the kind it
 * carries, a share, "×8", "parks", "writes". The two stand side by side, centred a third of the way along from
 * the connector's start and a little off its line, so that the line is never struck through its own words.
 * They are the first text of the run to give way: tags that would lie on another text are not drawn.
 *
 * Pure: pixels of the stage, y down; no three.js and no DOM.
 */

/** The words of a tag: this many pixels on screen at every zoom. */
export const TAG_FONT = 10
/** A tag is its words on a wash of the background: how tall the wash is, and how far it reaches either side of the words. */
export const TAG_HEIGHT = 14
export const TAG_PAD = 4
/** Between the two tags of a connector. */
export const TAG_GAP = 6
/** Between the connector's line and the nearest edge of its tags. */
export const TAG_OFF = 8
/** How far along the connector, from its start, its tags are centred. */
export const TAG_ALONG = 1 / 3
/** A connector carries at most this many tags. */
export const TAGS_MOST = 2
/** The words of one tag are cut to this width: a tag is a word or two, not a sentence. */
export const TAG_WIDEST = 150
/** The connector's own line keeps this far from the tags it passes: a line that touches words reads as struck through. */
const LINE_CLEAR = 2
/**
 * Where a side of the line leaves the room, no stretch of the connector comes nearer to its tags than the gap
 * less this: a pixel, since the box is set on whole pixels and a bend is seen as short straight stretches.
 */
const LINE_KEEP_LESS = 1
/** A line that leans less than this from upright has its tags to its right; any other has them above it. */
const UPRIGHT = 0.2
/** Tags keep this far from the picture of a shape and from the name under it, where they have the choice. */
const SHAPE_CLEAR = 2
const NO_BOXES: readonly Box[] = []

/** How wide the tags of a connector are together, from how wide the words of each are drawn. */
export function tagsWidth(words: readonly number[]): number {
  let width = 0
  for (const wide of words) width += Math.min(TAG_WIDEST, wide) + TAG_PAD * 2
  return width + TAG_GAP * Math.max(0, words.length - 1)
}

/** True where two boxes lie on each other. */
export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

/** True when the stretch from (x0, y0) to (x1, y1) passes through the rectangle, or comes nearer to it than `clear`. */
export function strikes(x0: number, y0: number, x1: number, y1: number, box: Box, clear = LINE_CLEAR): boolean {
  const left = box.x - clear
  const right = box.x + box.width + clear
  const top = box.y - clear
  const bottom = box.y + box.height + clear
  const dx = x1 - x0
  const dy = y1 - y0
  // The part of the stretch that is inside the rectangle, clipped side by side; nothing left: it passes by.
  let from = 0
  let to = 1
  for (let side = 0; side < 4; side++) {
    const p = side === 0 ? -dx : side === 1 ? dx : side === 2 ? -dy : dy
    const q = side === 0 ? x0 - left : side === 1 ? right - x0 : side === 2 ? y0 - top : bottom - y0
    if (p === 0) {
      if (q < 0) return false
      continue
    }
    const r = q / p
    if (p < 0) {
      if (r > to) return false
      if (r > from) from = r
    } else {
      if (r < from) return false
      if (r < to) to = r
    }
  }
  return true
}

/** True when the line through `points` points of `line` (x, y pairs) strikes the rectangle. */
function struck(line: ArrayLike<number>, points: number, box: Box): boolean {
  if (points === 1) return strikes(line[0], line[1], line[0], line[1], box)
  for (let i = 0; i + 1 < points; i++) {
    if (strikes(line[i * 2], line[i * 2 + 1], line[i * 2 + 2], line[i * 2 + 3], box)) return true
  }
  return false
}

/** How far a point is from a rectangle: 0 inside it. */
function toBox(x: number, y: number, box: Box): number {
  const dx = Math.max(box.x - x, 0, x - (box.x + box.width))
  const dy = Math.max(box.y - y, 0, y - (box.y + box.height))
  return Math.hypot(dx, dy)
}

/** How far a point is from the stretch from (x0, y0) to (x1, y1). */
function toStretch(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0
  const dy = y1 - y0
  const length = dx * dx + dy * dy
  let t = length > 0 ? ((px - x0) * dx + (py - y0) * dy) / length : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  return Math.hypot(px - (x0 + dx * t), py - (y0 + dy * t))
}

/**
 * Rounding, in pixels: a stretch that lies further from a rectangle than a reach and this much more has every
 * distance `reckonStretch` takes of it past that reach (each is reckoned to far less than this).
 */
const REACH_SLACK = 1e-3

/** True where the stretch from (x0, y0) to (x1, y1) lies further than `reach` from the rectangle, to its left or right, above or below it: told from its two ends alone. */
function outOfReach(x0: number, y0: number, x1: number, y1: number, box: Box, reach: number): boolean {
  const far = reach + REACH_SLACK
  return Math.min(x0, x1) - (box.x + box.width) > far || box.x - Math.max(x0, x1) > far || Math.min(y0, y1) - (box.y + box.height) > far || box.y - Math.max(y0, y1) > far
}

/** How near a stretch that stays outside the rectangle comes to it: it is nearest at one of its own ends or at a corner of the rectangle. */
function reckonStretch(x0: number, y0: number, x1: number, y1: number, box: Box): number {
  const right = box.x + box.width
  const bottom = box.y + box.height
  return Math.min(
    toBox(x0, y0, box),
    toBox(x1, y1, box),
    toStretch(box.x, box.y, x0, y0, x1, y1),
    toStretch(right, box.y, x0, y0, x1, y1),
    toStretch(box.x, bottom, x0, y0, x1, y1),
    toStretch(right, bottom, x0, y0, x1, y1),
  )
}

/**
 * How near the line through `points` points of `line` (x, y pairs) comes to the rectangle, in pixels: 0 when
 * it passes through it or touches it. No stretch is measured that lies further off than the nearest so far.
 * `within`: the gap is asked only as far as it is within that many pixels (`gapWithin`): a stretch out of that
 * reach is not measured either, and of a line that stays out of it the answer is some number past it.
 */
function reckonGap(line: ArrayLike<number>, points: number, box: Box, within = Infinity): number {
  let least = Infinity
  // A line of which nothing is seen is near nothing.
  if (points < 1) return least
  for (let i = 0; i < Math.max(1, points - 1); i++) {
    const x0 = line[i * 2]
    const y0 = line[i * 2 + 1]
    const more = i + 1 < points
    const x1 = more ? line[i * 2 + 2] : x0
    const y1 = more ? line[i * 2 + 3] : y0
    if (outOfReach(x0, y0, x1, y1, box, Math.min(within, least))) continue
    if (strikes(x0, y0, x1, y1, box, 0)) return 0
    least = Math.min(least, gapReckoning.ofStretch(x0, y0, x1, y1, box))
  }
  return least
}

/** The reckoning of a gap, asked by this name wherever a gap is not kept, and the measuring of one stretch for it: a test counts how often each runs. */
export const gapReckoning = { of: reckonGap, ofStretch: reckonStretch }

/** The gaps of one line as a drawing sees it: those the drawing in hand has asked for, and those the drawing before it asked of the same line. */
interface KeptGaps {
  line: ArrayLike<number>
  points: number
  asked: Map<string, number>
  before: ReadonlyMap<string, number>
}

const NO_GAPS: ReadonlyMap<string, number> = new Map()
/** By the route a line is drawn from, and by the line itself: both let go of what they keep when the route, or the line, is no more. */
const gapsOfRoute = new WeakMap<object, KeptGaps>()
const gapsOfLine = new WeakMap<ArrayLike<number>, KeptGaps>()

/**
 * THE GAPS OF A LINE THAT IS SEEN WHERE IT WAS ARE KEPT, BY ITS ROUTE. Placing the tags and the signs of a
 * drawing asks thousands of gaps of lines of up to 128 stretches (`lineGap`: of a tag's and a sign's own line;
 * what a sign asks of every other line is asked within a reach and not kept, `gapWithin`), and while a person carries one connector's end, or a shape
 * up the stack, every drawing asks them again though all but a few routes are the very objects they were.
 *
 * Whoever looks at the stage says here, once for each drawing that sees it anew, how each `route` is seen:
 * `line`, `points` points of it as x, y pairs, an array that is NEVER WRITTEN AGAIN. From then on `lineGap`
 * answers for that line from what is kept: what this drawing has asked of it already, and, where the route is
 * the same object as in the drawing before and is seen at the same pixels, what that drawing asked. A route
 * that is another object, or is seen elsewhere (the camera moved, the stage is another size), begins with
 * nothing; a gap that is not asked for again by the time the stage is next seen anew is let go there; and
 * nothing outlives its route or its line (the two WeakMaps above: no one has to say that a route is gone, and
 * there is no list to empty).
 *
 * WHAT A CHANGED ROUTE CAN CHANGE, and how far a gap reaches: a gap is between ONE line and ONE box and reaches
 * no further, so a changed route makes the gaps of its own line unknown and those of no other. Where a tag or a
 * sign STANDS is still decided anew in every such drawing, by the whole rule in its whole order (`tagBox`,
 * `tagsToDraw`, signRules.ts): a tag or a sign the changed line pushes, and whatever that one pushes in turn,
 * moves exactly as if all were laid from nothing, because the rule is asked again and only its measuring of
 * lines that stand is answered from what is kept. And a gap is kept under its box's own x, y, width and height
 * (the key in `lineGap`): a box that moved or changed its size is another gap, and is reckoned.
 */
export function keepGaps(route: object, line: ArrayLike<number>, points: number): void {
  const last = gapsOfRoute.get(route)
  let where = last !== undefined && last.points === points ? last : null
  for (let i = 0; where && i < points * 2; i++) if (where.line[i] !== line[i]) where = null
  const kept: KeptGaps = { line, points, asked: new Map(), before: where ? where.asked : NO_GAPS }
  gapsOfRoute.set(route, kept)
  gapsOfLine.set(line, kept)
}

/**
 * How near the line through `points` points of `line` comes to the rectangle (`reckonGap`): reckoned, unless
 * the line was said to be seen (`keepGaps`) and this gap is kept for it.
 */
export function lineGap(line: ArrayLike<number>, points: number, box: Box): number {
  const kept = gapsOfLine.get(line)
  if (!kept || kept.points !== points) return gapReckoning.of(line, points, box)
  const key = `${box.x},${box.y},${box.width},${box.height}`
  let gap = kept.asked.get(key)
  if (gap === undefined) {
    gap = kept.before.get(key) ?? gapReckoning.of(line, points, box)
    kept.asked.set(key, gap)
  }
  return gap
}

/**
 * How near the line comes to the rectangle AS FAR AS THAT IS WITHIN `reach` pixels: the very gap `lineGap`
 * answers where the line comes that near, and some number past `reach` where it does not. For what a sign asks
 * of EVERY line of a drawing about one of the many places it tries ("does it pass through here", "is it nearer
 * than my own line"): only the stretches within reach of the place are measured, where the whole reckoning
 * measures every stretch of every line for every place, in every frame of a camera move. Nothing is kept: the
 * asking costs no more than the looking up.
 */
export function gapWithin(line: ArrayLike<number>, points: number, box: Box, reach: number): number {
  return gapReckoning.of(line, points, box, reach)
}

/** True when a box lies on one of the shapes (the picture of a shape, the name under one), or nearer to it than tags keep. */
function onShape(box: Box, shapes: readonly Box[]): boolean {
  for (const shape of shapes) {
    if (
      box.x < shape.x + shape.width + SHAPE_CLEAR &&
      box.x + box.width > shape.x - SHAPE_CLEAR &&
      box.y < shape.y + shape.height + SHAPE_CLEAR &&
      box.y + box.height > shape.y - SHAPE_CLEAR
    )
      return true
  }
  return false
}

/**
 * Where the tags of a connector stand: a box `width` × `height`, beside the point `at` of the connector's line
 * (a third of the way along it), its nearest edge `off` from the line there (`TAG_OFF` for tags; a sign of the
 * connector, which stands beside its line by this same rule, is nearer: signRules.ts). `along` is the way the line
 * runs at that point, as it is seen; `line` the whole connector as it is seen, `points` points of it as x, y
 * pairs; `shapes` where the pictures of the shapes and the names under them are seen.
 *
 * The tags stand above their line, and to the right of a line that runs upright: where the eye looks for
 * words about a line. Where another stretch of the connector comes nearer to that place than the gap (it
 * turns a corner just there) they stand on its other side, when the whole connector keeps its distance
 * there. Where it does on neither side, they stand on the first side the connector does not come through;
 * where it comes through both, a line's height further out on either side; and where even that is struck,
 * where they would have stood first.
 *
 * Of those places the tags take the first that lies on no shape and on no name: the other side of the line, or
 * a line's height further out, where the place that comes first is on one. Tags are never left out for a
 * shape: where every place lies on one, they stand where they would with no shapes about.
 *
 * `mayStandFurther` is false for a sign of the connector: words a line's height out are still read as that
 * line's, a ring that far out belongs to no line. It has the two places right beside the line and no other.
 */
export function tagBox(
  line: ArrayLike<number>,
  points: number,
  at: { x: number; y: number },
  along: { x: number; y: number },
  width: number,
  height: number,
  shapes: readonly Box[] = NO_BOXES,
  off = TAG_OFF,
  mayStandFurther = true,
): Box {
  let dx = along.x
  let dy = along.y
  const length = Math.hypot(dx, dy)
  if (length > 1e-6) {
    dx /= length
    dy /= length
  } else {
    dx = 1
    dy = 0
  }
  // Square to the line, on the side that comes first: up the screen, or to the right of an upright line.
  let nx = dy
  let ny = -dx
  if (ny > UPRIGHT || (ny >= -UPRIGHT && nx < 0)) {
    nx = -nx
    ny = -ny
  }
  // From the line to the middle of the box: the gap, and as much of the box as lies that way.
  const reach = off + (Math.abs(nx) * width + Math.abs(ny) * height) / 2
  const keep = off - LINE_KEEP_LESS
  const further = reach + height + LINE_CLEAR * 2
  const boxAt = (far: number): Box => ({ x: at.x + nx * far - width / 2, y: at.y + ny * far - height / 2, width, height })
  // Where they would stand with no shapes about: `usual`, the first place that passes. They stand there unless
  // it lies on a shape and a later place does not.
  let usual: Box | null = null
  // First a side on which no stretch of the connector is nearer than the one the tags stand beside.
  for (let side = 1; side >= -1; side -= 2) {
    const box = boxAt(reach * side)
    if (lineGap(line, points, box) < keep) continue
    if (!onShape(box, shapes)) return box
    usual ??= box
  }
  if (usual) {
    // On a shape there: a line's height further out, where the connector keeps its distance as well; then the
    // other side, where the connector comes close but not through.
    for (let side = 1; mayStandFurther && side >= -1; side -= 2) {
      const box = boxAt(further * side)
      if (lineGap(line, points, box) >= keep && !onShape(box, shapes)) return box
    }
    for (let side = 1; side >= -1; side -= 2) {
      const box = boxAt(reach * side)
      if (!struck(line, points, box) && !onShape(box, shapes)) return box
    }
    return usual
  }
  let first: Box | null = null
  for (let attempt = 0; attempt < (mayStandFurther ? 4 : 2); attempt++) {
    const box = boxAt((attempt < 2 ? reach : further) * (attempt % 2 === 0 ? 1 : -1))
    first ??= box
    if (struck(line, points, box)) continue
    if (!onShape(box, shapes)) return box
    usual ??= box
  }
  return usual ?? first!
}

/**
 * Which connectors' tags are drawn: every connector's whose tags lie on nothing. `tags` has one entry for each
 * connector with tags, in the order they are to be kept (the first wins a place two of them want), `box` being
 * where its tags would stand; `taken` is where the other texts of the run stand (the caption, the plates, the
 * legend plate, the lines of shapes). A connector's tags that would lie on a taken box, or on tags already
 * kept, are not drawn: tags are the first to give way (6.4). To no sign of a connector: the signs are placed
 * after the tags and keep off them (signRules.ts).
 */
export function tagsToDraw(tags: Array<{ id: ID; box: Box }>, taken: readonly Box[]): Set<ID> {
  const drawn = new Set<ID>()
  const kept: Box[] = []
  for (const { id, box } of tags) {
    if (drawn.has(id)) continue
    let free = true
    for (let i = 0; free && i < taken.length; i++) free = !overlaps(box, taken[i])
    for (let i = 0; free && i < kept.length; i++) free = !overlaps(box, kept[i])
    if (!free) continue
    kept.push(box)
    drawn.add(id)
  }
  return drawn
}
