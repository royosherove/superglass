import { boxesOverlap } from '../kit/placement'
import type { Box } from '../kit/placement'
import { around, FROM_EDGE, FROM_SHAPE, within } from './place'
import type { Corner, Seen } from './place'

/**
 * The corner of the stage in which the card of a shape or of a connector stands (./WhatIsCard.tsx): the one
 * nearest to its item, so that the card covers neither the item nor what is around it. `cornerPlace` alone
 * chooses the corner; `cornerOfOneCard` asks it for one card among what is seen and remembers the answer.
 */

/** Each corner of the stage by its two edges, in the order that settles a tie: the top before the foot, the right before the left. */
export const CORNERS = {
  topRight: { right: true, foot: false },
  topLeft: { right: false, foot: false },
  bottomRight: { right: true, foot: true },
  bottomLeft: { right: false, foot: true },
} as const

export type StageCorner = keyof typeof CORNERS

const IN_ORDER = Object.keys(CORNERS) as StageCorner[]

/**
 * A card that stands leaves its corner only for one that is nearer to its item by more than this, in pixels of
 * the window: a shape that the camera moves across a middle line of the stage does not send its card to and fro.
 */
export const PLAINLY_NEARER = 48

export interface CornerAsk {
  stage: Box
  size: { width: number; height: number }
  /** Where the item is: a shape as the screen shows it, for a connector the point where the pointer rested. Its middle says which corner is nearest, and the card never lies on it. */
  item: Box
  /** What else the card never lies on and does not stand against: where it would, the corner is taken. */
  clearOf: readonly Box[]
  /** What stands on the stage: the card stands against it, along the side edge of the stage. */
  stands: readonly Box[]
  /** The corner in which the card stands already; null for a card that comes. */
  inCorner: StageCorner | null
}

/** A corner and the top left corner of the card in it, in pixels of the window. */
export interface InCorner extends Corner {
  corner: StageCorner
}

/** The corners in the order in which they are tried: the nearest to the item first, but the one the card stands in before every corner that is not plainly nearer. */
function inTurn({ stage, item, inCorner }: CornerAsk): StageCorner[] {
  const far = (corner: StageCorner): number => {
    const { right, foot } = CORNERS[corner]
    return Math.hypot(item.left + item.width / 2 - (stage.left + (right ? stage.width : 0)), item.top + item.height / 2 - (stage.top + (foot ? stage.height : 0)))
  }
  const nearestFirst = [...IN_ORDER].sort((a, b) => far(a) - far(b))
  if (inCorner === null) return nearestFirst
  const plainlyNearer = nearestFirst.filter((corner) => far(corner) < far(inCorner) - PLAINLY_NEARER)
  return [...plainlyNearer, inCorner, ...nearestFirst.filter((corner) => corner !== inCorner && !plainlyNearer.includes(corner))]
}

/**
 * Where the card stands in one corner, or null where that corner is taken. It begins `FROM_EDGE` from the two
 * edges; where something stands there it stands against it, under it at the top and over it at the foot, as far
 * from it as a card keeps from a shape. The corner is taken where the card is then not whole on the stage, has
 * its middle in the other half of the stage, or lies on its item or on what it is kept clear of.
 */
function placeIn(corner: StageCorner, { stage, size, item, clearOf, stands }: CornerAsk): Box | null {
  const { right, foot } = CORNERS[corner]
  const left = right ? stage.left + stage.width - FROM_EDGE - size.width : stage.left + FROM_EDGE
  let top = foot ? stage.top + stage.height - FROM_EDGE - size.height : stage.top + FROM_EDGE
  // Each step leaves at least one more thing behind, so there are no more steps than things.
  for (let step = 0; step <= stands.length; step++) {
    const card = { left, top, ...size }
    const met = stands.filter((other) => boxesOverlap(card, other))
    if (met.length === 0) {
      const middle = top + size.height / 2 - (stage.top + stage.height / 2)
      const inItsHalf = foot ? middle >= 0 : middle <= 0
      return within(card, stage, FROM_EDGE) && inItsHalf && ![item, ...clearOf].some((other) => boxesOverlap(card, other)) ? card : null
    }
    top = foot ? Math.min(...met.map((other) => other.top)) - FROM_SHAPE - size.height : Math.max(...met.map((other) => other.top + other.height)) + FROM_SHAPE
  }
  return null
}

/** The corner of the stage for a card and its place there: the first corner in turn that is not taken. Null where all four are. */
export function cornerPlace(ask: CornerAsk): InCorner | null {
  for (const corner of inTurn(ask)) {
    const card = placeIn(corner, ask)
    if (card) return { corner, left: card.left, top: card.top }
  }
  return null
}

/**
 * The corner of ONE card for as long as it shows, asked whenever its place is chosen (`steadyPlace` of
 * ./place.ts): among what is seen, for the shape with its connection dots, or for the point where the pointer
 * rested where the card is for no shape (a connector's). It stands against the bars and cards of the stage and
 * the watch window, never on what the small 3D model keeps. Null where no corner has room, and for a shape the camera does not see.
 */
export function cornerOfOneCard(): (pointer: Box | null, size: { width: number; height: number }, seen: Seen) => Corner | null {
  let inCorner: StageCorner | null = null
  return (pointer, size, seen) => {
    const item = seen.shape ? around(seen.shape, seen.dots) : pointer
    const stands = item && cornerPlace({ stage: seen.stage, size, item, clearOf: seen.model, stands: seen.bars, inCorner })
    inCorner = stands ? stands.corner : null
    return stands ? { left: stands.left, top: stands.top } : null
  }
}
