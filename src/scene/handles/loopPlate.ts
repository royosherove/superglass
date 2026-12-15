import type { Vec2 } from '../../model/types'
import { HIT_PAD, LOOP_SQUARE_OUT, PLATE_ASIDE, PLATE_BESIDE, PLATE_LIFT, PLATE_LINE, SIDE_SIZE, plateTall, plateWide } from './metrics'
import type { ReadoutPlace } from './Readout'

/**
 * Where the plate of a square of a picked loop stands (LoopHandles.tsx hangs it there). By itself on the far side
 * of the square from the loop; at another of its stands where that one would lie on a line of a loop, on a square
 * of its loop, or outside the room that the bars leave of the stage. Everything is in pixels as the page draws
 * them: the flat view never turns, so east on the plan is right on the page and south is down.
 */

/** A point of the page. */
export interface OnPage {
  x: number
  y: number
}

/** A box of the page by its edges. */
export interface PageBox {
  left: number
  top: number
  right: number
  bottom: number
}

/** A stand of the plate: the side of its point that it is hung on, and how many pixels farther out of the loop than the square that point is. */
export interface PlateStand {
  place: ReadoutPlace
  out: number
}

/** What a plate keeps off. */
export interface AroundPlate {
  /** The lines of the loops that the stage draws, the loop of the plate among them: the points of each stretch in its order. */
  lines: readonly (readonly OnPage[])[]
  /** The squares of the loop of the plate. */
  squares: readonly OnPage[]
  /** What the bars leave of the stage; null where nothing is known of it. */
  room: PageBox | null
}

/** The room that a square takes round its middle, and that a line takes on each side of its own. */
const SQUARE_ROOM = SIDE_SIZE / 2 + HIT_PAD
const LINE_ROOM = 2

/** The place of the plate where nothing is in its way: over the square where the way out of the loop leads up, on its left where it leads west, else straight beside it. */
function usualPlace({ x, z }: Vec2): ReadoutPlace {
  if (z < 0 && -z >= Math.abs(x)) return 'above'
  return x < 0 ? 'aboveLeft' : 'beside'
}

/**
 * The stands of a plate of so many letters for a way out of the loop (east, south), the usual one first. Hung
 * straight beside its point, a plate stands farther out the more the way leads up or down, so that it clears the
 * square; the last stand hangs it there as near the line of its loop as its lines allow.
 */
function standsOf(outward: Vec2, letters: number): PlateStand[] {
  const beside = (out: number): PlateStand => ({ place: 'beside', out: out * Math.abs(outward.z) })
  const usual = usualPlace(outward)
  const all: PlateStand[] = [{ place: 'above', out: 0 }, { place: 'aboveLeft', out: 0 }, beside(2 * PLATE_LINE)]
  const near = beside(Math.max(0, plateTall(letters) / 2 - LOOP_SQUARE_OUT + LINE_ROOM + 1))
  return [...all.filter((stand) => stand.place === usual), ...all.filter((stand) => stand.place !== usual), near]
}

/** The box of a plate of so many letters at a stand, as Readout.tsx hangs it at its point. */
export function plateBox(square: OnPage, outward: Vec2, { place, out }: PlateStand, letters: number): PageBox {
  const [x, y] = [square.x + outward.x * out, square.y + outward.z * out]
  const [wide, tall] = [plateWide(letters), plateTall(letters)]
  if (place === 'beside') return { left: x + PLATE_BESIDE, right: x + PLATE_BESIDE + wide, top: y - tall / 2, bottom: y + tall / 2 }
  const left = place === 'above' ? x + PLATE_ASIDE : x - PLATE_ASIDE - wide
  return { left, right: left + wide, top: y - PLATE_LIFT - tall, bottom: y - PLATE_LIFT }
}

const grown = (box: PageBox, by: number): PageBox => ({ left: box.left - by, top: box.top - by, right: box.right + by, bottom: box.bottom + by })
const holds = (box: PageBox, { x, y }: OnPage): boolean => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

/** Whether the straight line from one point of the page to another runs through a box. */
function crosses(box: PageBox, from: OnPage, to: OnPage): boolean {
  // The share of the way at which the line enters the box and at which it leaves it, between each pair of edges.
  let [enters, leaves] = [0, 1]
  for (const [travel, low, high] of [[to.x - from.x, box.left - from.x, box.right - from.x], [to.y - from.y, box.top - from.y, box.bottom - from.y]]) {
    if (travel === 0) {
      if (low > 0 || high < 0) return false
      continue
    }
    enters = Math.max(enters, Math.min(low / travel, high / travel))
    leaves = Math.min(leaves, Math.max(low / travel, high / travel))
  }
  return enters <= leaves
}

/** Whether a plate in this box lies whole in the room, on no square and on no line. */
function standsFree(box: PageBox, { lines, squares, room }: AroundPlate): boolean {
  if (room && (box.left < room.left || box.top < room.top || box.right > room.right || box.bottom > room.bottom)) return false
  const offSquares = grown(box, SQUARE_ROOM)
  if (squares.some((square) => holds(offSquares, square))) return false
  const offLines = grown(box, LINE_ROOM)
  return !lines.some((line) => line.some((point, at) => at > 0 && crosses(offLines, line[at - 1], point)))
}

/**
 * The stand of the plate of a square: the first of its stands at which it lies whole in the room that the bars
 * leave, on no line of a loop and on no square of its own loop; the usual stand where none is so. `held`: the
 * stand that it has in a drag: it keeps that one for as long as it is free, so that it does not go from side to
 * side while the hand moves.
 */
export function loopPlateStand(square: OnPage, outward: Vec2, letters: number, around: AroundPlate, held: PlateStand | null = null): PlateStand {
  const stands = standsOf(outward, letters)
  const kept = held && stands.find((stand) => stand.place === held.place && stand.out === held.out)
  return [...(kept ? [kept] : []), ...stands].find((stand) => standsFree(plateBox(square, outward, stand, letters), around)) ?? stands[0]
}
