import { Vector4 } from 'three'
import type { Box } from '../factory/plateLayout'
import { textBoxesOf } from '../factory/stageText'
import { ROOM_NAME_AIR_PX } from './constants'

/**
 * A ring of work is not drawn where a readable name stands (a name never moves and is
 * never lost because a ring comes or goes). A name is what says WHICH shape works, and it stands where it
 * stands with no run on the stage, 3 px from its shape, where the ring's band runs: so the band gives way, of
 * the shape's own ring and of a neighbour's alike, and no name steps aside, hops or is dropped for a ring.
 *
 * The names are those of the stage's book (stageText.ts), the ones in hand and the others, in pixels of the
 * stage. Every ring of work reads the same list, kept here once for all of them: the graphics card is handed
 * each box with the air a name keeps from a ring round it, and leaves out what of the band lies in one.
 */

/** The most names the rings keep off at once: those in hand first, then the others in the book's order. */
export const NAMES_KEPT_OFF = 96

const boxes = Array.from({ length: NAMES_KEPT_OFF }, () => new Vector4())

/** What the material of every ring of work is handed, one object each: the boxes (left, top, right, bottom; y down) and how many of them count. */
export const namesKeptOff = { boxes: { value: boxes }, count: { value: 0 } }

/** The book's two lists as they were read last: each is another list once a name of it has moved. */
let inHand: readonly Box[] | null = null
let others: readonly Box[] | null = null

/** Reads where the names stand in the drawing about to be made. Costs two looks unless a name has come, gone or moved. */
export function readNamesKeptOff(): void {
  const hand = textBoxesOf('hand')
  const names = textBoxesOf('names')
  if (hand === inHand && names === others) return
  inHand = hand
  others = names
  let count = 0
  for (const list of [hand, names]) {
    for (const box of list) {
      if (count === NAMES_KEPT_OFF) break
      boxes[count++].set(box.x - ROOM_NAME_AIR_PX, box.y - ROOM_NAME_AIR_PX, box.x + box.width + ROOM_NAME_AIR_PX, box.y + box.height + ROOM_NAME_AIR_PX)
    }
  }
  namesKeptOff.count.value = count
}
