import { create } from 'zustand'
import type { Answers } from '../../patterns/types'
import { openingAnswers, patternOf } from './cards'
import type { Card } from './cards'
import { refusalOfAll } from './form'
import { keepAnswers } from './kept'
import { listReferences } from './references'
import type { ReferenceList } from './references'

/**
 * The gallery's own small store: which tab of the Examples dialog is in front (kept for the session, so a
 * reload opens on Examples again), the reference factories there are to show, and the card whose questions are
 * open with the answers in its rows. The answers live here, not in the form: the foot's button makes the
 * drawing from them, and the foot says the keys by whether references stand above the cards.
 */
export type GalleryTab = 'examples' | 'patterns'

/** A card whose questions are open, and the answers its rows hold now (one that is not offered among them). */
export interface Asked {
  card: Card
  given: Answers
}

interface Gallery {
  tab: GalleryTab
  /** The references as they were read when the cards last came up. */
  references: ReferenceList
  /** Null: the cards are shown. */
  asked: Asked | null
  show: (tab: GalleryTab) => void
  /** Reads the references anew: what the app ships and what this browser keeps. */
  readReferences: () => void
  /** Opens a card's questions with the answers they start from. */
  ask: (card: Card) => void
  /** New answers in the rows. A pattern's are kept in this browser while they are offered. */
  answer: (given: Answers) => void
  /** From the questions back to the cards. */
  back: () => void
}

/** The list before it was read, and of a browser that keeps none. */
export const NONE_YET: ReferenceList = { listed: [], refused: [] }

export const useGallery = create<Gallery>((set, get) => ({
  tab: 'examples',
  references: NONE_YET,
  asked: null,
  show: (tab) => set({ tab, asked: null }),
  readReferences: () => set({ references: listReferences() }),
  ask: (card) => set({ asked: { card, given: openingAnswers(card) } }),
  answer: (given) => {
    const asked = get().asked
    if (!asked) return
    set({ asked: { ...asked, given } })
    const pattern = patternOf(asked.card)
    if (asked.card.kind === 'pattern' && pattern && refusalOfAll(pattern, given) === null) keepAnswers(pattern, given)
  },
  back: () => set({ asked: null }),
}))

/** Whether the tab "Patterns" of the Examples dialog is in front. */
export function usePatternsInFront(): boolean {
  return useGallery((s) => s.tab === 'patterns')
}
