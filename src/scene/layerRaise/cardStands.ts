import { PLATE_ASIDE, PLATE_LIFT, plateTall, plateWide } from '../handles/metrics'
import type { ReadoutPlace } from '../handles/Readout'
import { TAB } from '../stage/sheets/tabSlide'

/** Where the card of a dragged layer's name stands on the page (DragCard.tsx draws it there). */

/** A point of the page, in client pixels. */
interface OnPage {
  x: number
  y: number
}

/** The card is reckoned as wide as a plate can be. */
const PLATE_WIDE = plateWide(Number.POSITIVE_INFINITY)

/** The edges of the stage on the page, in client pixels. */
export interface StageEdges extends Band {
  left: number
  right: number
}

/** What a thing takes of the page from its top to its bottom, in client pixels. */
export interface Band {
  top: number
  bottom: number
}

/**
 * Where the card stands for a pointer on the page: the page point its plate is hung over, and on which side of
 * it. Over the pointer by the height of a name, to the right; to the left where the stage ends before the plate
 * would; and as far under the pointer where over it the plate would not be whole on the stage or would lie on
 * the dragged name (`name`: a layer at its stop leaves its name behind the pointer). So the plate is whole on the
 * stage, never under the pointer (it begins PLATE_ASIDE to its side) and never on the name.
 */
export function cardStands(pointer: OnPage, stage: StageEdges, letters: number, name: Band | null): OnPage & { place: ReadoutPlace } {
  // A pointer that has left the stage: the card waits at the edge where it left.
  const x = Math.min(Math.max(pointer.x, stage.left), stage.right)
  const hand = Math.min(Math.max(pointer.y, stage.top), stage.bottom)
  const tall = plateTall(letters)
  const [over, under] = [hand - TAB.height, hand + TAB.height + PLATE_LIFT + tall]
  const whole = (y: number): boolean => y - PLATE_LIFT - tall >= stage.top && y - PLATE_LIFT <= stage.bottom
  const offTheName = (y: number): boolean => !name || y - PLATE_LIFT <= name.top || y - PLATE_LIFT - tall >= name.bottom
  const y = [over, under].find((one) => whole(one) && offTheName(one)) ?? [over, under].find(whole) ?? over
  return { x, y, place: x + PLATE_ASIDE + PLATE_WIDE <= stage.right ? 'above' : 'aboveLeft' }
}
