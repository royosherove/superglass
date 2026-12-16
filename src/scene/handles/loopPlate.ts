import type { Vec2 } from '../../model/types'
import { HIT_PAD, LOOP_SQUARE_OUT, PLATE_ASIDE, PLATE_BESIDE, PLATE_FAR, PLATE_LIFT, PLATE_LINE, SIDE_SIZE, plateDrawn } from './metrics'
import type { ReadoutPlace } from './Readout'

/**
 * Where the plate of a square of a picked loop stands (LoopHandles.tsx hangs it there). By itself on the far side
 * of the square from the loop; at another of its stands where that one would lie on a line of a loop, on a square
 * of its loop, on a bar that stands on the stage, or outside the room that the bars leave of it; at rest inside its loop, between its two
 * lines, where every stand beside the square is taken; and after those just beyond a line of a loop around its own,
 * not far from its square. Where it finds no room at all it stands whole on the stage, over a line of another loop
 * if need be. Its box is reckoned as the page draws it for its words at the text size in use (`type`: the size of
 * its words in pixels, handed on to `plateDrawn`). Everything is
 * in pixels as the page draws them: the flat view never turns, so east on the plan is right on the page and south
 * is down.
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

/** A stand of the plate: the side of its point that it is hung on, and how many pixels farther out of the loop than the square that point is; under nought it is inside the loop. */
export interface PlateStand {
  place: ReadoutPlace
  out: number
  /** Of a stand beyond a line of a loop around its own: which of the lines that the way out of the loop crosses, the nearest to the square being 1. */
  beyond?: number
}

/** What a plate keeps off. */
export interface AroundPlate {
  /** The lines of the loops that the stage draws, the loop of the plate among them: the points of each stretch in its order. */
  lines: readonly (readonly OnPage[])[]
  /** Those of the lines that are of the loop of the plate; where they are not told, a plate that finds no room keeps its usual stand. */
  own?: readonly (readonly OnPage[])[]
  /** The squares of the loop of the plate. */
  squares: readonly OnPage[]
  /** What the bars leave of the stage; null where nothing is known of it. */
  room: PageBox | null
  /** The bars and the cards that stand fixed on the stage. */
  bars?: readonly PageBox[]
}

/** The room that a square takes round its middle, and that a line takes on each side of its own. */
const SQUARE_ROOM = SIDE_SIZE / 2 + HIT_PAD
const LINE_ROOM = 2

/** The place of the plate where nothing is in its way: over the square where the way out of the loop leads up, on its left where it leads west, else straight beside it. */
function usualPlace({ x, z }: Vec2): ReadoutPlace {
  if (z < 0 && -z >= Math.abs(x)) return 'above'
  return x < 0 ? 'aboveLeft' : 'beside'
}

/** How far from a square, on its way out of the loop, that way crosses a line, the nearest first: lines of other loops, since the line of its own loop lies behind the square. */
function crossedBeyond(square: OnPage, outward: Vec2, lines: AroundPlate['lines']): number[] {
  const far = lines.flatMap((line) =>
    line.flatMap((to, at) => {
      if (at === 0) return []
      const [from, along] = [{ x: line[at - 1].x - square.x, y: line[at - 1].y - square.y }, { x: to.x - line[at - 1].x, y: to.y - line[at - 1].y }]
      const turn = outward.x * along.y - outward.z * along.x
      if (turn === 0) return []
      // The share of the stretch at which the way meets it, and how far along the way that is.
      const share = (from.x * outward.z - from.y * outward.x) / turn
      const out = (from.x * along.y - from.y * along.x) / turn
      return out > 0 && share >= 0 && share <= 1 ? [out] : []
    }),
  )
  // Two stretches that meet on the way are one line.
  return far.sort((a, b) => a - b).filter((out, at) => at === 0 || out - far[at - 1] > LINE_ROOM)
}

/**
 * The stands of a plate that says these words at a square, for its way out of the loop (east, south), the usual
 * one first. Hung straight beside its point, a plate stands farther out the more the way leads up or down, so that
 * it clears the square; the last stand beside the square hangs it there as near the line of its loop as its lines
 * allow. `inside`: after those, one stand beside the square on the far side of that line, as near it as the plate
 * allows. Last, hung straight beside its point too, a stand beyond each line that the way out crosses, the nearest
 * first: as near that line as the plate lies on no line there, its near edge short of the next line on the way
 * and no farther than `PLATE_FAR` from the square.
 */
function standsOf(square: OnPage, outward: Vec2, says: string, type: number | undefined, lines: AroundPlate['lines'], inside: boolean): PlateStand[] {
  const beside = (out: number): PlateStand => ({ place: 'beside', out: out * Math.abs(outward.z) })
  const usual = usualPlace(outward)
  const all: PlateStand[] = [{ place: 'above', out: 0 }, { place: 'aboveLeft', out: 0 }, beside(2 * PLATE_LINE)]
  const { wide, tall } = plateDrawn(says, type)
  const near = beside(Math.max(0, tall / 2 - LOOP_SQUARE_OUT + LINE_ROOM + 1))
  // How far the plate reaches along a way from the point that it is hung straight beside.
  const reach = ({ x, z }: Vec2): number => (x > 0 ? PLATE_BESIDE + wide : PLATE_BESIDE) * x + (Math.abs(z) * tall) / 2
  const within: PlateStand = { place: 'beside', out: 0 - Math.max(0, LOOP_SQUARE_OUT + LINE_ROOM + 1 + reach(outward)) }
  const crossed = crossedBeyond(square, outward, lines)
  const back = reach({ x: -outward.x, z: -outward.z })
  const far = crossed.flatMap((line, at): PlateStand[] => {
    // A line that lies on a slant or in a bow runs on under a plate that clears it on the way out alone: farther out by a pixel at a time.
    for (let nearEdge = line + LINE_ROOM + 1; nearEdge <= Math.min(PLATE_FAR, crossed[at + 1] ?? PLATE_FAR); nearEdge++) {
      const stand: PlateStand = { place: 'beside', out: nearEdge + back, beyond: at + 1 }
      if (offLines(plateBox(square, outward, stand, says, type), lines)) return [stand]
    }
    return []
  })
  return [...all.filter((stand) => stand.place === usual), ...all.filter((stand) => stand.place !== usual), near, ...(inside ? [within] : []), ...far]
}

/** The box of a plate that says these words at a stand, as Readout.tsx hangs it at its point. */
export function plateBox(square: OnPage, outward: Vec2, { place, out }: PlateStand, says: string, type?: number): PageBox {
  const [x, y] = [square.x + outward.x * out, square.y + outward.z * out]
  const { wide, tall } = plateDrawn(says, type)
  if (place === 'beside') return { left: x + PLATE_BESIDE, right: x + PLATE_BESIDE + wide, top: y - tall / 2, bottom: y + tall / 2 }
  const left = place === 'above' ? x + PLATE_ASIDE : x - PLATE_ASIDE - wide
  return { left, right: left + wide, top: y - PLATE_LIFT - tall, bottom: y - PLATE_LIFT }
}

const grown = (box: PageBox, by: number): PageBox => ({ left: box.left - by, top: box.top - by, right: box.right + by, bottom: box.bottom + by })
const holds = (box: PageBox, { x, y }: OnPage): boolean => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
const meets = (box: PageBox, other: PageBox): boolean => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top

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

/** Whether a plate in this box lies whole in the room, on no bar and on no square of its loop. */
function standsWhole(box: PageBox, { squares, room, bars = [] }: AroundPlate): boolean {
  if (room && (box.left < room.left || box.top < room.top || box.right > room.right || box.bottom > room.bottom)) return false
  if (bars.some((bar) => meets(box, bar))) return false
  const offSquares = grown(box, SQUARE_ROOM)
  return !squares.some((square) => holds(offSquares, square))
}

/** Whether a plate in this box lies on none of these lines. */
function offLines(box: PageBox, lines: AroundPlate['lines']): boolean {
  const withRoom = grown(box, LINE_ROOM)
  return !lines.some((line) => line.some((point, at) => at > 0 && crosses(withRoom, line[at - 1], point)))
}

/**
 * The stand of the plate of a square: the first of its stands at which it lies whole in the room that the bars
 * leave, on no bar, on no line of a loop and on no square of its own loop. Where none is so and the room is known:
 * the first at which it lies whole in that room, on no bar, on no square and on no line of its own loop, so that
 * it can be read, over a line of another loop; the usual stand where none is so either. `held`: the stand that it
 * has in a drag: it keeps that one for as long as it is free, so that it does not go from side to side while the
 * hand moves; a stand beyond a line is the same stand for as long as it is beyond that line, however far from the
 * square that is. `inHand`: its square is dragged: it takes no stand inside the loop then, where it would lie
 * between the two lines that the hand brings together.
 */
export function loopPlateStand(
  square: OnPage,
  outward: Vec2,
  says: string,
  around: AroundPlate,
  held: PlateStand | null = null,
  inHand = held !== null,
  type?: number,
): PlateStand {
  const stands = standsOf(square, outward, says, type, around.lines, !inHand)
  const kept = held && stands.find((stand) => stand.place === held.place && (held.beyond === undefined ? stand.out === held.out : stand.beyond === held.beyond))
  const boxed = [...(kept ? [kept] : []), ...stands].map((stand) => ({ stand, box: plateBox(square, outward, stand, says, type) }))
  const { own, room } = around
  const free = boxed.find(({ box }) => standsWhole(box, around) && offLines(box, around.lines))
  const whole = free ?? (own && room ? boxed.find(({ box }) => standsWhole(box, around) && offLines(box, own)) : undefined)
  return (whole ?? boxed[boxed.length - stands.length]).stand
}
