import { create } from 'zustand'
import type { ExplanationBlock } from '../../model/types'
import { notHandedSays } from './pictureAsked'

/** What an explanation shows small and the one large viewer over the stage shows large: a picture, and what it shows. */
export interface ShownLarge {
  src: string
  alt: string
}

/** What the viewer has in hand: the pictures of ONE explanation, in their order, and which of them it shows. */
export interface Shown {
  pictures: readonly ShownLarge[]
  at: number
}

/** What the viewer shows now (./Viewer.tsx); null while it is closed. One at a time: the next takes the place of the last. */
export const useShownLarge = create<{ shown: Shown | null }>(() => ({ shown: null }))

/** The pictures of these blocks that can be shown large, in their order: the ones that are there and that an element may be handed. */
export const largeOf = (blocks: readonly ExplanationBlock[]): ShownLarge[] =>
  blocks.flatMap((block) => (block.block === 'picture' && block.src !== undefined && notHandedSays(block.src) === null ? [{ src: block.src, alt: block.alt }] : []))

/** Shows one of an explanation's pictures large (the first, unless said). Nothing where it has none. */
export function showLarge(pictures: readonly ShownLarge[], at = 0): void {
  if (pictures.length > 0) useShownLarge.setState({ shown: { pictures, at: Math.min(Math.max(at, 0), pictures.length - 1) } })
}

/** Goes to the picture after the one shown (1) or before it (-1); stays at the first and at the last. */
export function stepLarge(by: 1 | -1): void {
  const { shown } = useShownLarge.getState()
  if (shown) showLarge(shown.pictures, shown.at + by)
}

export const closeLarge = (): void => useShownLarge.setState({ shown: null })
