import type { Appears, Marker, MarkerSize } from '../../hereMarker/choice'
import { SIZE_PX } from '../../hereMarker/outline'
import { bearerOf, HOP_MS, HOP_PX, hopNow, HOPS, TIP_GAP } from '../../hereMarker/place'
import type { Box } from '../../hereMarker/place'
import { CARD_SKETCH } from './cardSketch'
import type { Spot } from './zoneWallSketch'

/**
 * The marker on what is selected at one moment of its play: what the small picture of Settings' part "Marker on
 * what is selected" paints (./MarkerPlayPicture.tsx). Two plain shapes side by side and a pointer that selects
 * one of them: the marker comes when "Appears" says, to the shape that the stage would give it, and hops as
 * "Pulses" says, by the rules of the stage (src/hereMarker/place.ts). Pure: the moment is handed in.
 */

/** Which of the two shapes: the left one or the right one. */
export type Which = 0 | 1

/** The air over a large marker at the top of its hop, a shape's size, and the bare canvas under the shapes. */
const AIR = 4
const SHAPE = { width: 48, height: 24 } as const
const FOOT = 8

/** The picture's size on the page: as wide as the picture of a shape's card, as high as a large marker needs at the top of its hop over a shape. */
export const MARKER_SKETCH = { width: CARD_SKETCH.width, height: AIR + HOP_PX + SIZE_PX.large.height + TIP_GAP + SHAPE.height + FOOT } as const

/** The two shapes on the picture. */
export const SHAPES: readonly [Box, Box] = [box(52), box(124)]

function box(middle: number): Box {
  return { x: middle - SHAPE.width / 2, y: MARKER_SKETCH.height - FOOT - SHAPE.height, ...SHAPE }
}

/** Where the pointer comes from: bare canvas between the feet of the two shapes. */
const COMES_FROM: Spot = [86, 88]
/** Where it rests on the left shape. */
const ON_SHAPE: Spot = [SHAPES[0].x + SHAPE.width / 2 + 8, SHAPES[0].y + 10]

/** A play by the clock, in milliseconds from its beginning: the pointer comes to rest on the left shape and, a moment later, selects it. */
const [RESTS, SELECTS] = [400, 500]
/** Where the marker appears after a going: the pointer leaves the shape for the bare canvas, and a moment later the selection goes on to the other shape. */
const [LEAVES, HAS_LEFT, GOES_ON] = [900, 1300, 1600]
/** The marker stays for the hops of a marker that comes and for two hops' time more: one that then stands is told from one that hops on. */
const STAYS = (HOPS + 2) * HOP_MS
/** The way of the pointer back to where it came from, at the end of a play. */
const GOES_BACK = 400

/** When the selection comes that the marker appears on. */
const comes = (appears: Appears): number => (appears === 'going' ? GOES_ON : SELECTS)

/** How long one play takes, in milliseconds: the same with every choice of "Pulses". */
export const markerPlayMs = (appears: Appears): number => comes(appears) + STAYS

/** The moment of a play at which the picture stands when it does not play: the hops of a marker that came are over, and it stands. */
export const markerStill = (appears: Appears): number => (comes(appears) + HOPS * HOP_MS) / markerPlayMs(appears)

export interface MarkerSketch {
  /** The shape that is selected, or none. */
  selected: Which | null
  /** Where the tip of the pointer is. */
  pointer: Spot
  /** The marker: the shape that it stands over and how far it is lifted, in pixels; or no marker. */
  marker: { over: Which; lift: number } | null
}

/** A glide from one place to another that starts and ends gently, between two times. */
function glide(from: Spot, to: Spot, at: number, begins: number, ends: number): Spot {
  const part = Math.min(1, Math.max(0, (at - begins) / (ends - begins)))
  const eased = part * part * (3 - 2 * part)
  return [from[0] + (to[0] - from[0]) * eased, from[1] + (to[1] - from[1]) * eased]
}

/** Where a marker of a size stands on the picture: its tip over the middle of a shape, lifted by a hop. */
export function markerBox(size: MarkerSize, over: Which, lift: number): Box {
  const { width, height } = SIZE_PX[size]
  const shape = SHAPES[over]
  return { x: shape.x + (shape.width - width) / 2, y: shape.y - TIP_GAP - height - lift, width, height }
}

/**
 * What the picture shows of the marker at a moment of its play, from 0 to 1 of `markerPlayMs`. The pointer comes
 * to the left shape and selects it. On every selection the marker comes to that shape. After a going the shape
 * has its outline and no marker; the pointer leaves, the selection goes on to the right shape with no pointer
 * on it, as a key that walks to the next shape does, and the marker comes there. It hops as `pulses` says. While
 * the marker is not shown none stands. The play ends where it began: nothing selected, the pointer on the bare canvas.
 */
export function markerSketch({ shown, pulses, appears }: Pick<Marker, 'shown' | 'pulses' | 'appears'>, moment: number): MarkerSketch {
  const ms = markerPlayMs(appears)
  const at = moment * ms
  const [leaves, hasLeft] = appears === 'going' ? [LEAVES, HAS_LEFT] : [ms - GOES_BACK, ms]
  const pointer = at < leaves ? glide(COMES_FROM, ON_SHAPE, at, 0, RESTS) : glide(ON_SHAPE, COMES_FROM, at, leaves, hasLeft)
  if (at < SELECTS || at >= ms) return { selected: null, pointer, marker: null }

  const byGoing = appears === 'going' && at >= GOES_ON
  const selected: Which = byGoing ? 1 : 0
  const bearer = shown === 'never' ? null : bearerOf({ pointedOut: null, ringed: null, nodeIds: [String(selected)], edgeIds: [], appears, byGoing })
  if (!bearer) return { selected, pointer, marker: null }
  const { lift } = hopNow({ pulses, by: bearer.by, elapsed: at - comes(appears), lessMotion: false, standsBack: false })
  return { selected, pointer, marker: { over: selected, lift: lift ?? 0 } }
}
