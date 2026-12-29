import type { ID } from '../model/types'

/**
 * The card of a take: which card stood while it was made (the track `card` of ./take.ts, which the recorder
 * notes; ./takeStanding.ts holds the track). An entry is the item that the card is for, how the card stood and
 * the neighbour that the hand pointed at in it, or none from where the card went: ids and closed words, and
 * nothing of what the card says. A film shows the card by it (src/export/filmCard.ts). Pure.
 */

/** How a card stands: in a corner of the stage, or beside its item. */
export type CardStands = 'corner' | 'beside'

/** The card of a shape or of a connector, as it says itself that it stands (./cardStanding.ts). */
export interface CardStanding {
  readonly kind: 'shape' | 'connector'
  readonly id: ID
  readonly stands: CardStands
}

export interface CardNoted extends CardStanding {
  /** The neighbour that the hand points at in the small map of the card. */
  readonly neighbour: ID | null
}

export function sameCard(a: CardNoted, b: CardNoted): boolean {
  return a.kind === b.kind && a.id === b.id && a.stands === b.stands && a.neighbour === b.neighbour
}
