import type { ArchDocument, ID, Vec3 } from '../../model/types'
import { markWords, readEnd } from '../../ui/inside/ends'
import type { DrawnAs, EndName } from '../../ui/inside/ends'

/**
 * The end mark: a small plate beside the end of a connector that says a shape inside the shape it ends at (or
 * starts from). Where it stands and when it shows, as pure functions of the document and of the route; the
 * component (`EndMarks.tsx`) only asks the camera how many pixels a world unit is.
 */

/** The plate's side on screen, in pixels, at every zoom. */
export const MARK_PX = 14
/** How far back from the tip of the end the plate's middle stands, along the line. */
export const MARK_BACK_PX = 10
/** How far off the line the plate's middle stands: half the plate and a clear gap, so it never reads as an arrowhead or a bar across the line. */
export const MARK_SIDE_PX = 13
/** On a connector shorter than this on screen the mark shows only while the connector or its shape is selected or pointed at. */
export const SHORT_PX = 40
/** Pointing at the last pixels of the end says what the mark says. */
export const END_REACH_PX = 14

export interface EndMark {
  key: string
  edgeId: ID
  end: EndName
  /** The shape the end is at: the one with the diagram inside. */
  shapeId: ID
  layerId: ID
  /** What it says on pointing: "Goes in at PR event, inside CI pipeline." */
  words: string
  /** AI factory: the shape said takes no part in a run, so a run reads the end as nothing said. */
  muted: boolean
}

/** Every end of the open diagram that says a shape which is there, each shape named as `as` draws it. A shape that is gone never shows. */
export function endMarksOf(doc: ArchDocument, factory: boolean, as?: DrawnAs): EndMark[] {
  const marks: EndMark[] = []
  for (const edge of Object.values(doc.edges)) {
    for (const end of ['source', 'target'] as const) {
      if (typeof edge[end].inside !== 'string') continue
      const reading = readEnd(doc, edge.id, end, { factory, as })
      const words = reading ? markWords(reading) : null
      if (!reading || words === null) continue
      marks.push({ key: `${edge.id}.${end}`, edgeId: edge.id, end, shapeId: reading.shape.id, layerId: reading.shape.layerId, words, muted: reading.idle })
    }
  }
  return marks
}

export interface EndOfLine {
  /** Where the line meets its shape. */
  tip: Vec3
  /** The way the line runs into the shape there, as a unit vector on the layer's plane. */
  into: { x: number; z: number }
}

/** The end of a drawn route (its samples from the start to the end) and the way the line runs into the shape. */
export function endOfLine(samples: readonly Vec3[], end: EndName): EndOfLine | null {
  if (samples.length < 2) return null
  const ordered = end === 'target' ? samples : [...samples].reverse()
  const tip = ordered[ordered.length - 1]
  for (let i = ordered.length - 2; i >= 0; i--) {
    const dx = tip.x - ordered[i].x
    const dz = tip.z - ordered[i].z
    const length = Math.hypot(dx, dz)
    if (length > 1e-6) return { tip, into: { x: dx / length, z: dz / length } }
  }
  // A line that only rises or falls (between two layers, one above the other): beside it to the west.
  return { tip, into: { x: 0, z: 1 } }
}

/** A point of the stage as it is seen: pixels, y down. */
export interface OnScreen {
  x: number
  y: number
}

/**
 * The two places a plate may stand, as it is seen (pixels, y down): back from the tip along the line and off
 * it to one side. `into` is the way the line runs into the shape on screen, a unit vector. The first is the
 * side of choice, the same for every line that runs the same way: above a line that runs across the screen
 * and left of one that runs up or down, away from where a shape's name hangs (under it) and from where a
 * waiting sign stands (its south corner). The second is the other side, for when a text stands on the first.
 */
export function markPlaces(tip: OnScreen, into: OnScreen): [OnScreen, OnScreen] {
  let side = { x: into.y, y: -into.x }
  if (side.y > 1e-6 || (Math.abs(side.y) <= 1e-6 && side.x > 0)) side = { x: -side.x, y: -side.y }
  const at = (sign: 1 | -1): OnScreen => ({
    x: tip.x - into.x * MARK_BACK_PX + sign * side.x * MARK_SIDE_PX,
    y: tip.y - into.y * MARK_BACK_PX + sign * side.y * MARK_SIDE_PX,
  })
  return [at(1), at(-1)]
}

/** Each next pair of places stands this much further back along the line: a plate's side, so no two tries share a pixel. */
export const MARK_STEP_PX = MARK_PX
/** How many pairs of places further back are tried at the most, after the pair at the end itself. */
export const MARK_STEPS_BACK = 4

/**
 * The places a plate may stand when a text of the stage is on both places at the end (a shape's readable name
 * stands above the shape, on the very end of a connector that leaves it northward): pair by pair further back
 * ALONG THE LINE AS IT IS SEEN, round its bends, each pair as `markPlaces` has it (the side of choice first).
 * `line` is the connector on screen from the tip of this end backward; `length` is how long it is there. A
 * plate never passes the middle of its connector: beyond it, it would read as the other end's.
 */
export function markPlacesBack(line: readonly OnScreen[], length: number): OnScreen[] {
  const places: OnScreen[] = []
  for (let step = 1; step <= MARK_STEPS_BACK; step++) {
    const back = MARK_BACK_PX + step * MARK_STEP_PX
    if (back + MARK_PX / 2 > length / 2) break
    // The point of the line this far from the tip, and the way the line runs toward the tip there.
    let left = back
    for (let i = 1; i < line.length; i++) {
      const dx = line[i - 1].x - line[i].x
      const dy = line[i - 1].y - line[i].y
      const piece = Math.hypot(dx, dy)
      if (piece < 1e-6) continue
      if (left <= piece) {
        const into = { x: dx / piece, y: dy / piece }
        const on = { x: line[i - 1].x - into.x * left, y: line[i - 1].y - into.y * left }
        // `markPlaces` steps back from a tip: handed the point that far ahead, it answers the two places beside `on`.
        places.push(...markPlaces({ x: on.x + into.x * MARK_BACK_PX, y: on.y + into.y * MARK_BACK_PX }, into))
        break
      }
      left -= piece
    }
  }
  return places
}

/** A plate that steps back keeps this much air from its own line and from its own shape, in pixels. */
export const MARK_AIR_PX = 2

/**
 * Whether a plate with its middle here would lie on the line as it is seen: round a bend the place beside one
 * stretch may be on the next one. Its own stretch is `MARK_SIDE_PX` away, which is clear.
 */
export function markOnLine(line: readonly OnScreen[], place: OnScreen): boolean {
  const reach = MARK_PX / 2 + MARK_AIR_PX
  for (let i = 1; i < line.length; i++) {
    if (distanceToSegment(place.x, place.y, line[i - 1].x, line[i - 1].y, line[i].x, line[i].y) < reach) return true
  }
  return false
}

/** Whether a plate with its middle here would lie on a box of the stage: the shape its end is at, as it is seen. */
export function markOnBox(box: { x: number; y: number; width: number; height: number }, place: OnScreen): boolean {
  const reach = MARK_PX / 2 + MARK_AIR_PX
  return place.x + reach > box.x && place.x - reach < box.x + box.width && place.y + reach > box.y && place.y - reach < box.y + box.height
}

/** Whether a mark is drawn: always on a connector long enough on screen, else only while it or its shape is in hand. */
export function markShows(lengthOnScreen: number, inHand: boolean): boolean {
  return lengthOnScreen >= SHORT_PX || inHand
}

/** How far a point is from a segment, both on screen. */
export function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const along = dx * dx + dy * dy
  const t = along === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / along))
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
}

/** Where a drawn mark is on the canvas, in pixels: its middle, the tip of its end and the last pixels of the line. */
export interface SeenMark {
  /** The mark's own key: its connector and its end. */
  key: string
  words: string
  x: number
  y: number
  tipX: number
  tipY: number
  backX: number
  backY: number
  /**
   * The plate is not drawn (a short connector that is not in hand; no clear place at rest): only the last
   * pixels of the end answer the pointer, and bring the mark into hand.
   */
  noPlate?: true
}

/**
 * Whether a plate with its middle here would share a pixel with a plate already placed. Two plates never do,
 * but for one case: ends that say the same sentence at the very same place are one picture (six connectors
 * that meet a wrapped shape at one point, each going in at the same shape inside).
 */
export function markOnMark(drawn: readonly SeenMark[], place: OnScreen, words: string): boolean {
  for (const other of drawn) {
    if (other.noPlate) continue
    const dx = Math.abs(place.x - other.x)
    const dy = Math.abs(place.y - other.y)
    // Two places a plate's side apart along a line touch and share nothing: half a pixel for the arithmetic.
    if (dx > MARK_PX - 0.5 || dy > MARK_PX - 0.5) continue
    if (dx < 0.5 && dy < 0.5 && other.words === words) continue
    return true
  }
  return false
}

/** What stands where a plate may want to stand, as the stage shows it in this frame. */
export interface MarkRoom {
  /** The plates placed before this one in the frame. */
  drawn: readonly SeenMark[]
  /** True where a plate with its middle here would lie over a text of the stage. */
  underText: (place: OnScreen) => boolean
  /** True where it would lie on a shape or on another connector of the end's shape: asked of the places further back only. */
  inTheWay: (place: OnScreen) => boolean
}

/**
 * Where the plate of an end stands, or null where it is not drawn. `line` is the connector as it is seen from
 * the tip of this end backward, `length` how long it is there, `into` the way it runs into its shape on screen.
 *
 * The two places at the end first (the side of choice, then the other side), then pair by pair further back.
 * A place is taken only where the plate is under no text, is OFF ITS OWN LINE (a line that turns a few pixels
 * before its end runs through the place beside that end) and shares no pixel with a plate already placed
 * (ends that meet their shape at one point carry a plate each, so each says its own sentence); further back
 * also only clear of the shapes and of the other connectors of its shape. Where no place is clear the mark is
 * left out at rest; in hand it is drawn all the same: off its own line and off the other plates where it can be.
 */
export function placeOfMark(line: readonly OnScreen[], length: number, into: OnScreen, words: string, inHand: boolean, room: MarkRoom): OnScreen | null {
  if (line.length === 0) return null
  const atEnd = markPlaces(line[0], into)
  const offLine = (place: OnScreen): boolean => !markOnLine(line, place)
  const alone = (place: OnScreen): boolean => !markOnMark(room.drawn, place, words)
  const clear = (place: OnScreen): boolean => offLine(place) && alone(place) && !room.underText(place)
  const back = markPlacesBack(line, length)
  const found = atEnd.find(clear) ?? back.find((place) => clear(place) && !room.inTheWay(place))
  if (found || !inHand) return found ?? null
  return (
    atEnd.find((place) => offLine(place) && alone(place)) ??
    back.find((place) => offLine(place) && alone(place) && !room.inTheWay(place)) ??
    [...atEnd, ...back].find(offLine) ??
    atEnd[0]
  )
}

/**
 * Every mark the pointer is on: the plate it is on, or else every end whose last pixels it is on (ends that
 * meet their shape at one point share those pixels, and an end whose plate is not drawn answers there too).
 */
export function marksUnder(seen: readonly SeenMark[], x: number, y: number): SeenMark[] {
  const reach = MARK_PX / 2 + 2
  const plates = seen.filter((mark) => !mark.noPlate && Math.abs(x - mark.x) <= reach && Math.abs(y - mark.y) <= reach)
  if (plates.length > 0) return plates
  return seen.filter((mark) => distanceToSegment(x, y, mark.tipX, mark.tipY, mark.backX, mark.backY) <= 5)
}

/** No mark is in hand under the pointer. */
export const NO_MARKS: ReadonlySet<string> = new Set()

/**
 * The marks in hand under the pointer, given those that were and those it is on now. What came into hand
 * under the pointer stays in hand until the pointer is on no mark: plates that stepped aside for each other
 * keep their places while one of them is read. Answers `held` itself where nothing changes.
 */
export function heldMarks(held: ReadonlySet<string>, under: readonly SeenMark[]): ReadonlySet<string> {
  if (under.length === 0) return held.size === 0 ? held : NO_MARKS
  if (under.every((mark) => held.has(mark.key))) return held
  return new Set([...held, ...under.map((mark) => mark.key)])
}

/** What the marks say together, or null for none: each different sentence once, one to a line, so that what is said is true of every end pointed at. */
export function wordsOfMarks(marks: readonly SeenMark[]): string | null {
  const said = [...new Set(marks.map((mark) => mark.words))]
  return said.length > 0 ? said.join('\n') : null
}

/** The words of the marks the pointer is on (a plate, or the last pixels of an end), or null. */
export function markUnder(seen: readonly SeenMark[], x: number, y: number): string | null {
  return wordsOfMarks(marksUnder(seen, x, y))
}
