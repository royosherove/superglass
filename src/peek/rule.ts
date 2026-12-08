import type { ID } from '../model/types'

/**
 * WHAT A PEEK IS: while the pointer rests on a connected shape in the small map,
 * that shape is marked on the drawing so that a person sees where it is, and the
 * view goes to it and its surroundings; when the pointer leaves, the view goes back
 * to where it was. ONE at a time for the whole page: the shape that is marked on
 * the drawing, and where the view is: at HOME, OUT at a neighbour, or COMING HOME.
 *
 * Pure: a peek and what happened give the next peek and what is asked of the camera. The hand's times and
 * distances are here and nowhere else. "A peek" is the code's word: nothing a person reads says it.
 */

/** A place on the page, in its pixels. */
export interface Point {
  x: number
  y: number
}

/** How far from where the map first heard the pointer a move must be before a peek begins: a hand that has just pressed, or under which a card arrived, drifts less. */
export const WAKE_PX = 6

/** A hand at rest sends moves of a pixel or two: within this of one place it has not left it. */
const STILL_PX = 3

/** How long the hand rests on a tile before the view goes there. No crossing meets it: the slowest moves 59 px in this time. */
export const REST_MS = 300

/** How long the hand may be off the map, in the card, before the view goes home: the tiles lie at the map's edges and a hand slips. */
export const SLIP_MS = 200

/**
 * How long the view stays out once the pointer has left the card: the card's usual second (`USUAL_STAY_MS` of
 * src/ui/whatIs/staysFor.ts; src/ui/neighbours/peek.test.ts holds the two equal), whatever stay a person chose
 * for the card itself: a view is not held out by a card nobody points in.
 */
export const AWAY_MS = 1000

/** A move that ends within this of the place last heard is the page's (a card that arrived under a pointer at rest, a map that scrolled), not the hand's. */
const PAGE_PX = 1

/** Where the view is. */
export type Where = 'home' | 'out' | 'comingHome'

/** Where in the card the hand is: on the tile of a neighbour that can be shown, elsewhere in the map, or off the map. */
export type Place = { on: 'tile'; shape: ID } | { on: 'map' } | { on: 'card' }

/** A place the hand has not left, since when, and the tile it is on there (null: on no tile). */
interface Still {
  at: Point
  since: number
  tile: ID | null
}

export interface Peek {
  /** The neighbour marked on the drawing. */
  shape: ID | null
  where: Where
  /** The neighbour the view went to last, while it is not home. */
  wentTo: ID | null
  /** Where the pointer was first heard since the card came or was pressed; null until it is heard. */
  origin: Point | null
  /** The place last heard. */
  heard: Point | null
  /** The hand has moved `WAKE_PX` from the origin onto a tile: from then its moves are followed. */
  awake: boolean
  still: Still | null
  /** Since when the hand is off the map with the view out. */
  slipped: number | null
  /** Since when the pointer is off the card with the view out. */
  leftAt: number | null
}

export type PeekEvent =
  | { is: 'moved'; at: Point; place: Place; time: number }
  /** Time has passed with no move. */
  | { is: 'time'; time: number }
  | { is: 'leftCard'; time: number }
  /** A tile or the way back was pressed, at that place (null: by a key). */
  | { is: 'pressed'; at: Point | null }
  | { is: 'pressedPlate' }
  /** A key that is not the walk's, or the page is hidden or left: home at once. */
  | { is: 'cutShort' }
  | { is: 'cardGone' }
  /** The tile of the neighbour marked is no longer on the page. */
  | { is: 'tileGone' }
  /** The person took the camera while the view was out. */
  | { is: 'taken' }
  | { is: 'homeLanded' }

/**
 * What is asked of the camera. `go`: keep the view the person has and show that neighbour with its
 * surroundings, `atOnce` without waiting for the camera's rest; `home`: back with the fit's own move;
 * `homeAtOnce`: home when the call returns; `forget`: the view the camera has is the person's.
 */
export type Ask = { go: ID; atOnce: boolean } | 'home' | 'homeAtOnce' | 'forget'

export interface Next {
  peek: Peek
  asks: readonly Ask[]
}

/** No peek, the view at home, the pointer last heard at `heard`. */
export function asleep(heard: Point | null = null, origin: Point | null = null): Peek {
  return { shape: null, where: 'home', wentTo: null, origin, heard, awake: false, still: null, slipped: null, leftAt: null }
}

/**
 * No peek, the pointer at the place last heard, after a key or a taking of the camera. A hand that has just
 * pressed a key drifts: where it was heard in the card that stands, the origin is taken anew at that place. In
 * a card that is gone it has no origin to take (`cardGone` came first: the key that ends a peek takes the
 * pointer's card away too, and the card goes before the peek hears the key): the place the hand pointed at
 * there is not the origin of the next card, where the same small shape stands at the same place and the hand
 * that comes back to it must wake.
 */
const asleepWhereHeard = (peek: Peek): Peek => asleep(peek.heard, peek.origin && peek.heard)

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

const unasked = (peek: Peek): Next => ({ peek, asks: [] })

/** The mark goes; the view, where it is out, goes home with its move. */
function ends(peek: Peek): Next {
  const over: Peek = { ...peek, shape: null, still: null, slipped: null, leftAt: null }
  return peek.where === 'out' ? { peek: { ...over, where: 'comingHome' }, asks: ['home'] } : unasked(over)
}

/**
 * The pointer has left the card's box. The card itself stays a while yet (src/ui/whatIs/hands.ts: until the
 * pointer has been away from it and from its shape for the time a person chose, which may be long), and a view
 * that is out stays out, its neighbour marked, for `AWAY_MS` from this moment and no longer: it comes home then
 * by itself, or sooner when the card goes (`cardGone`), or by the hand's slip once the pointer is back in the
 * card. A neighbour that was only marked is marked no longer.
 */
function leftCard(peek: Peek, time: number): Next {
  return peek.where === 'out' ? unasked({ ...peek, still: null, slipped: null, leftAt: time }) : ends(peek)
}

/** The place the hand has not left: the one it had while it stays within `STILL_PX` of it on the same tile, else this one from now. */
function stillAt(still: Still | null, at: Point, tile: ID | null, time: number): Still {
  return still && still.tile === tile && apart(still.at, at) <= STILL_PX ? still : { at, since: time, tile }
}

function moved(was: Peek, at: Point, place: Place, time: number): Next {
  // A move heard is a pointer in the card again, the page's own move too: its time off the card is over.
  const peek: Peek = was.leftAt === null ? was : { ...was, leftAt: null }
  if (peek.heard && apart(peek.heard, at) <= PAGE_PX) return unasked(peek)
  const origin = peek.origin ?? at
  const heard: Peek = { ...peek, heard: at, origin }
  if (!heard.awake && (place.on !== 'tile' || apart(origin, at) <= WAKE_PX)) return unasked(heard)
  const hand: Peek = { ...heard, awake: true }
  if (place.on === 'card') return unasked({ ...hand, shape: null, still: null, slipped: hand.where === 'out' ? (hand.slipped ?? time) : null })
  if (place.on === 'map') return unasked({ ...hand, still: stillAt(hand.still, at, null, time), slipped: null })
  const onTile: Peek = { ...hand, shape: place.shape, still: stillAt(hand.still, at, place.shape, time), slipped: null }
  // Back on the tile last peeked at while the view is on its way home: out again at once, with no second rest.
  if (onTile.where === 'comingHome' && onTile.wentTo === place.shape) return { peek: { ...onTile, where: 'out' }, asks: [{ go: place.shape, atOnce: true }] }
  return unasked(onTile)
}

/** Whether the view is at the neighbour of the tile the hand rests on. */
const isAt = (peek: Peek, tile: ID): boolean => peek.where === 'out' && peek.wentTo === tile

/** What the hand's rest at `still` does once it has lasted: on a tile the view goes there; on no tile the peek ends. Null where it does nothing. */
function rested(peek: Peek, still: Still): Next | null {
  if (still.tile === null) return peek.shape !== null || peek.where === 'out' ? ends(peek) : null
  if (isAt(peek, still.tile)) return null
  return { peek: { ...peek, where: 'out', wentTo: still.tile }, asks: [{ go: still.tile, atOnce: false }] }
}

function timePassed(peek: Peek, time: number): Next {
  if (peek.leftAt !== null && time - peek.leftAt >= AWAY_MS) return ends(peek)
  if (peek.slipped !== null && time - peek.slipped >= SLIP_MS) return ends(peek)
  if (peek.still && time - peek.still.since >= REST_MS) return rested(peek, peek.still) ?? unasked(peek)
  return unasked(peek)
}

/** The moment at which `{ is: 'time' }` next changes something, with no move before it; null where time alone changes nothing. */
export function wakesAt(peek: Peek): number | null {
  if (peek.leftAt !== null) return peek.leftAt + AWAY_MS
  if (peek.slipped !== null) return peek.slipped + SLIP_MS
  return peek.still && rested(peek, peek.still) ? peek.still.since + REST_MS : null
}

/** The next peek, and what is asked of the camera for it. */
export function step(peek: Peek, event: PeekEvent): Next {
  switch (event.is) {
    case 'moved':
      return moved(peek, event.at, event.place, event.time)
    case 'time':
      return timePassed(peek, event.time)
    case 'leftCard':
      return leftCard(peek, event.time)
    case 'tileGone':
    case 'pressedPlate':
      return ends(peek)
    case 'cardGone': {
      const { peek: over, asks } = ends(peek)
      return { peek: { ...asleep(peek.heard), where: over.where, wentTo: over.wentTo }, asks }
    }
    case 'pressed': {
      // The origin is taken anew at the press: a hand that has just pressed drifts.
      const at = event.at ?? peek.heard
      return { peek: asleep(at, at), asks: peek.where === 'home' ? [] : ['forget'] }
    }
    case 'cutShort':
      return { peek: asleepWhereHeard(peek), asks: peek.where === 'home' ? [] : ['homeAtOnce'] }
    case 'taken':
      return unasked(asleepWhereHeard(peek))
    case 'homeLanded':
      return unasked(peek.where === 'comingHome' ? { ...peek, where: 'home', wentTo: null } : peek)
  }
}
