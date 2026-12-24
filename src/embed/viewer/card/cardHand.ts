import { connectorsBetween } from '../../../model/neighbours'
import type { ID } from '../../../model/types'
import { peekedNow, sayPeeked } from '../../../peek/peeked'
import { asleep, step, wakesAt } from '../../../peek/rule'
import type { PeekEvent, Place } from '../../../peek/rule'
import { useDoc } from '../../../store/docStore'
import { SIDES } from '../../../ui/neighbours/map'
import type { CardSays, TileSays } from './cardSays'

/**
 * The hand of the card on its small map: a pointer on the row of a neighbour marks that neighbour on the
 * drawing. When a mark comes and when it goes is the rule of the app (src/peek/rule.ts), fed with where the
 * pointer is: on the row of a neighbour that the drawing shows, elsewhere among the rows of the map, or on the
 * rest of the card. The view stays where it is: what the rule asks of the camera is answered by nothing, and a
 * way home that it asks has landed at once. What is marked is said to the page (src/peek/peeked.ts), from
 * which the stage draws. One for the whole page, as the card is.
 */

/** A row of the map wears this, so that the hand knows where the map begins and ends (./cardMap.tsx). */
export const MAP_ROW = 'data-map'

/** The neighbour whose row a move of the pointer is on, told by the row itself. */
const ON_THE_ROW = new WeakMap<Event, TileSays>()

let peek = asleep()
let timer = 0
/** The shape of the card that the pointer is on. */
let from: ID | null = null

const now = (): number => performance.now()

function hear(event: PeekEvent): void {
  const next = step(peek, event)
  peek = next.asks.includes('home') ? step(next.peek, { is: 'homeLanded' }).peek : next.peek
  // The connectors are reckoned where the neighbour changes, and not at each move on its row.
  if (peek.shape !== (peekedNow()?.shape ?? null)) sayPeeked(peek.shape !== null && from !== null ? { shape: peek.shape, connectors: connectorsBetween(useDoc.getState().doc, from, peek.shape) } : null)
  window.clearTimeout(timer)
  const at = wakesAt(peek)
  if (at !== null) timer = window.setTimeout(() => hear({ is: 'time', time: now() }), Math.max(0, at - now()))
}

/** Where on the card a move is: the gap between two rows of the map is the map's, by the boxes of its first row and its last. */
function placeOf(card: HTMLElement, move: PointerEvent): Place {
  const tile = ON_THE_ROW.get(move)
  if (tile) return { on: 'tile', shape: tile.id }
  const rows = [...card.children].filter((row) => row.hasAttribute(MAP_ROW))
  const among = rows.length > 0 && rows[0].getBoundingClientRect().top <= move.clientY && move.clientY <= rows[rows.length - 1].getBoundingClientRect().bottom
  return { on: among ? 'map' : 'card' }
}

/** For the row of a neighbour that the drawing shows: what it does at a move of the pointer on it. */
export const onTheRowOf =
  (tile: TileSays) =>
  ({ nativeEvent }: { nativeEvent: Event }): void =>
    void ON_THE_ROW.set(nativeEvent, tile)

/** The pointer moved on the card of this shape. */
export function handMoves(shape: ID, card: HTMLElement, move: PointerEvent): void {
  from = shape
  hear({ is: 'moved', at: { x: move.clientX, y: move.clientY }, place: placeOf(card, move), time: now() })
}

/** The pointer left the card. */
export const handLeaves = (): void => hear({ is: 'leftCard', time: now() })

/** The card says this now: a neighbour whose row is no longer in it is marked no longer. */
export function rowsAre({ map }: CardSays): void {
  if (peek.shape !== null && !SIDES.flatMap((side) => map[side].tiles).some(({ id, shown }) => shown && id === peek.shape)) hear({ is: 'tileGone' })
}

/** The card went: nothing stays marked. */
export function handGoes(): void {
  hear({ is: 'cardGone' })
  from = null
}
