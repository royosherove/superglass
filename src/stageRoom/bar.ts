import type { RoomBox, RoomSide, RoomSize } from './types'

/**
 * WHERE A THING THAT FOLLOWS THE SELECTION MAY STAND: the candidates of the bar over a selection, in the order
 * they are tried. The first is the rule the bar has always had (`placeBy` of src/ui/inspector/placement.ts,
 * which a pure folder may not import: the rule stands here a second time until one place holds both), then the
 * other side of the selection, then the nearest places just off each box the thing must keep off.
 */

/** Closest a placed thing comes to the stage's edge. */
export const MARGIN = 8
/** How close a placed thing may come to a fixed box or to a thing placed before it. */
export const CLEARANCE = 6
/** The room the wished side must offer before a thing that left it comes back, and how far an anchor moves before the side is chosen again. */
export const STAY_PX = 16

export interface Candidate {
  box: RoomBox
  side: RoomSide
}

/** The two sides a thing that follows a selection stands on. */
type Upright = 'above' | 'below'

const opposite = (side: Upright): Upright => (side === 'above' ? 'below' : 'above')

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value))

/** Where a thing so tall stands on that side of the bounds, `gap` away. */
function yOn(side: Upright, bounds: RoomBox, tall: number, gap: number): number {
  return side === 'above' ? bounds.y - gap - tall : bounds.y + bounds.height + gap
}

/** How much room a side has beyond the thing and the stage's margin; under 0: it does not fit there. */
function roomOn(side: Upright, bounds: RoomBox, size: RoomSize, stage: RoomSize, gap: number): number {
  const y = yOn(side, bounds, size.height, gap)
  return side === 'above' ? y - MARGIN : stage.height - MARGIN - (y + size.height)
}

/**
 * The first wish: on the wished side of the bounds, on the other when the wished one has no room (or when the
 * thing stood on the other and the wished one offers less than `STAY_PX`); centred on the part of the bounds
 * in sight; kept `MARGIN` inside the stage whatever happens.
 */
export function wish(bounds: RoomBox, size: RoomSize, stage: RoomSize, wished: Upright, previous: RoomSide | null, gap: number): Candidate {
  const other = opposite(wished)
  const room = roomOn(wished, bounds, size, stage, gap)
  const otherFits = roomOn(other, bounds, size, stage, gap) >= 0
  const side = otherFits && (room < 0 || (previous === other && room < STAY_PX)) ? other : wished

  const lowest = Math.max(MARGIN, stage.height - size.height - MARGIN)
  const y = clamp(yOn(side, bounds, size.height, gap), MARGIN, lowest)
  const centre = (Math.max(bounds.x, 0) + Math.min(bounds.x + bounds.width, stage.width)) / 2
  const rightmost = stage.width - size.width - MARGIN
  const x = rightmost < MARGIN ? (stage.width - size.width) / 2 : clamp(centre - size.width / 2, MARGIN, rightmost)
  return { box: { x: Math.round(x), y: Math.round(y), ...size }, side }
}

/** The same place on the other side of the bounds, where the thing fits there. */
function flipped(from: Candidate, bounds: RoomBox, stage: RoomSize, gap: number): Candidate | null {
  const side = opposite(from.side as Upright)
  const y = Math.round(yOn(side, bounds, from.box.height, gap))
  const fits = y >= MARGIN && y <= stage.height - from.box.height - MARGIN
  return fits ? { box: { ...from.box, y }, side } : null
}

/**
 * Every place just off a side of a box of `off`, straight down or up from `from`, to its left or right, or both,
 * whole inside `within`: each handed to `each` with how far it is from `from`; of two as far the one straight
 * down or up, where the thing stays centred, counts as the nearer.
 */
function eachJustOff(from: Candidate, within: RoomBox, off: readonly RoomBox[], each: (far: number, x: number, y: number) => void): void {
  const { width, height } = from.box
  const xs = new Set([from.box.x])
  const ys = new Set([from.box.y])
  for (const box of off) {
    xs.add(Math.ceil(box.x + box.width)).add(Math.floor(box.x - width))
    ys.add(Math.ceil(box.y + box.height)).add(Math.floor(box.y - height))
  }
  const inside = (at: number, long: number, from: number, room: number) => at >= from && at <= from + room - long
  for (const y of ys) {
    if (!inside(y, height, within.y, within.height)) continue
    for (const x of xs) {
      if (!inside(x, width, within.x, within.width) || (x === from.box.x && y === from.box.y)) continue
      each(Math.abs(x - from.box.x) + Math.abs(y - from.box.y) + (x === from.box.x ? 0 : 0.5), x, y)
    }
  }
}

/** The places just off the boxes of `off` (`eachJustOff`), the nearest first. */
export function nearest(from: Candidate, within: RoomBox, off: readonly RoomBox[]): Candidate[] {
  const { width, height } = from.box
  const found: Array<{ far: number; x: number; y: number }> = []
  eachJustOff(from, within, off, (far, x, y) => found.push({ far, x, y }))
  return found.sort((a, b) => a.far - b.far).map(({ x, y }) => ({ box: { x, y, width, height }, side: from.side }))
}

/**
 * The first place of `nearest` that `passes`, or null, found without making and ordering them all: a place is
 * asked only where it is nearer than the nearest found so far. With many boxes to keep off (every shape of a
 * crowded drawing) the list is thousands of places long and one pass may ask for it at each size.
 */
export function nearestThat(from: Candidate, within: RoomBox, off: readonly RoomBox[], passes: (place: Candidate) => boolean): Candidate | null {
  let found = null as { far: number; place: Candidate } | null
  eachJustOff(from, within, off, (far, x, y) => {
    if (found && far >= found.far) return
    const place = { box: { ...from.box, x, y }, side: from.side }
    if (passes(place)) found = { far, place }
  })
  return found?.place ?? null
}

export interface CandidatesOf {
  /** What the thing stands at. */
  bounds: RoomBox
  size: RoomSize
  stage: RoomSize
  /** The side it wishes, and whether it may take the other. */
  wished: Upright
  flips: boolean
  /** Whether it may leave its anchor for a place just off a box in its way. */
  slides: boolean
  /** The side it stood on, while the selection and the stage are the ones it chose for. */
  previous: RoomSide | null
  gap: number
  /** Every box it must keep off, each already as large as the distance it keeps. */
  off: readonly RoomBox[]
}

/** The first wish, and the same place on the other side where the thing may take it: tried before any place it slides to. */
function atTheBounds(of: CandidatesOf): [Candidate, ...Candidate[]] {
  const first = wish(of.bounds, of.size, of.stage, of.wished, of.previous, of.gap)
  const second = of.flips ? flipped(first, of.bounds, of.stage, of.gap) : null
  return second ? [first, second] : [first]
}

/** Where a thing that slides may stand: the stage but for its margin. */
const insideMargin = (stage: RoomSize): RoomBox => ({ x: MARGIN, y: MARGIN, width: stage.width - 2 * MARGIN, height: stage.height - 2 * MARGIN })

/** Every place a thing of that size may be tried at, in the order tried. */
export function candidates(of: CandidatesOf): Candidate[] {
  const tried = atTheBounds(of)
  return [...tried, ...(of.slides ? nearest(tried[0], insideMargin(of.stage), of.off) : [])]
}

/** The first of `candidates(of)` that `passes`, or null: found without making them all. */
export function firstCandidate(of: CandidatesOf, passes: (place: Candidate) => boolean): Candidate | null {
  const tried = atTheBounds(of)
  return tried.find(passes) ?? (of.slides ? nearestThat(tried[0], insideMargin(of.stage), of.off, passes) : null)
}
