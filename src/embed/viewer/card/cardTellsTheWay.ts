import type { FlowingPlace } from '../../../hoverFlow/flowing'
import { isLargeDrawing } from '../../../hoverFlow/large'
import type { ID } from '../../../model/types'
import type { CardSays } from './cardSays'
import { hasNeighbours } from './worthACard'

/** A card of an embedded diagram, as far as the way of its connectors goes. */
export interface CardUp {
  shape: ID
  says: CardSays
  /** True once the card stands drawn in a corner of the frame. */
  placed: boolean
  /** True where the reader's machine asks for less motion. */
  lessMotion: boolean
  /** The drawing on the stage. */
  drawing: Parameters<typeof isLargeDrawing>[0]
}

/**
 * Tells the place that shows the way of connectors (src/hoverFlow/flowing.ts) that the card of a shape is up,
 * so that the drawing shows which way the connectors of that shape carry. It speaks only for a card that
 * stands drawn in a corner and lists a neighbour. The place hears whether less motion is asked and whether the
 * drawing is a large one BEFORE it hears of the shape: no dot travels for a moment where arrowheads are due.
 * Answers the function that says the card is gone, and nothing where it told nothing. A card that stays up
 * while something else points at it needs no change here: it is up from this call until that function runs.
 */
export function cardTellsTheWay(place: Pick<FlowingPlace, 'tellLessMotion' | 'tellLarge' | 'tellShown'>, { shape, says, placed, lessMotion, drawing }: CardUp): (() => void) | undefined {
  if (!placed || !hasNeighbours(says)) return undefined
  place.tellLessMotion(lessMotion)
  place.tellLarge(isLargeDrawing(drawing))
  place.tellShown({ shape })
  return () => place.tellShown(null)
}
