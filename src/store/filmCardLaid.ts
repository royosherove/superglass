import type { ID } from '../model/types'
import type { CardStands } from '../record/takeCard'

/**
 * The card that a recording shows at the picture it draws, as whoever draws the recording lays it
 * (src/export/hoverLaid.ts) and the card itself reads it (src/ui/whatIs/WhatIsCard.tsx). It holds all that the
 * card asks beside the drawing: what it is for, how and by which place of the pointer it stands and the theme it
 * wears. While it is laid nothing is asked of the person at the page. One card is one object.
 */
export interface FilmCardLaid {
  readonly item: { readonly node: ID } | { readonly connector: ID }
  /** The millisecond of the recording at which it came: another card of the same item is another one. */
  readonly came: number
  readonly stands: CardStands
  /** Where the pointer rested as it came, as shares of the box of the stage. */
  readonly pointer: { readonly x: number; readonly y: number }
  /** The room of the arrow that is drawn there, from its tip and in pixels of the screen; null where none is drawn. */
  readonly arrow: { readonly left: number; readonly top: number; readonly width: number; readonly height: number } | null
  /** The theme of the recording. */
  readonly theme: 'dark' | 'light'
  /** Whether it is seen on the page. False in a film, which draws a photograph of it (src/export/cardPhoto.ts). */
  readonly seen: boolean
}
