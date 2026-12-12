import { create } from 'zustand'

/** What the card "New pack installed" says, a line each, and the folder of the pack that a press shows. */
export interface NewPacksCard {
  heading: string
  /** The name of the pack, or of the first packs where several came. */
  names: string
  /** What the one pack brings; null where several came. */
  brings: string | null
  /** What a press does. */
  press: string
  folder: string
}

interface Raised {
  card: NewPacksCard | null
  /** How many cards were raised: a card that takes the place of another is a new one, with its own ten seconds. */
  count: number
}

/** The card that stands, if one does. Small: it is in the first download, and the card itself is not. */
export const useNewPacks = create<Raised>(() => ({ card: null, count: 0 }))

/** Shows a card, in place of the one that stands. */
export const raiseCard = (card: NewPacksCard): void => useNewPacks.setState(({ count }) => ({ card, count: count + 1 }))

/** Takes the card away. */
export const endCard = (): void => useNewPacks.setState({ card: null })
