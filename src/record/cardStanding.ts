import type { CardStanding } from './takeCard'

/**
 * The card that stands on the stage now, as that card says it (src/ui/whatIs/WhatIsCard.tsx, the one writer),
 * for a recording that notes it. A card that has no place is on the page and does not stand: it says nothing here.
 */
let standing: CardStanding | null = null
const listeners = new Set<() => void>()

export const cardStandingNow = (): CardStanding | null => standing

/** Calls `listener` whenever another card stands, or none. Answers the function that stops it. */
export function onCardStanding(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

function say(next: CardStanding | null): void {
  standing = next
  for (const listener of listeners) listener()
}

/** This card stands. Answers the function that says that it went; it says nothing where another card stands by then. */
export function sayCardStands(card: CardStanding): () => void {
  say(card)
  return () => {
    if (standing === card) say(null)
  }
}
