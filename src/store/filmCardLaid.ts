import type { ID } from '../model/types'
import type { CardStands } from '../record/takeCard'

/**
 * The card that a recording shows at the picture it draws, as whoever draws the recording lays it
 * (src/export/hoverLaid.ts) and the card itself reads it (src/ui/whatIs/WhatIsCard.tsx). It holds all that the
 * card asks beside the drawing: what it is for, how and by which place of the pointer it stands and the theme it
 * wears. While it is laid nothing is asked of the person at the page. One card is one object for as long as the
 * hand points at the same neighbour in it.
 */
export interface FilmCardLaid {
  readonly item: { readonly node: ID } | { readonly connector: ID }
  /** The millisecond of the recording at which it came: another card of the same item is another one. */
  readonly came: number
  readonly stands: CardStands
  /** Where the pointer rested as it came, as shares of the box of the stage. */
  readonly pointer: { readonly x: number; readonly y: number }
  /** The neighbour that the hand pointed at in the small map of the card: its tile is lit, and the marker stands over it on the stage. Null where it pointed at none. */
  readonly neighbour: ID | null
  /** Whether the hand has pointed at a neighbour since the card came: the view may be out at one or on its way home, and where the shape of the card is seen now does not say where the card stood. */
  readonly viewMayBeOut: boolean
  /** The room of the arrow that is drawn there, from its tip and in pixels of the screen; null where none is drawn. */
  readonly arrow: { readonly left: number; readonly top: number; readonly width: number; readonly height: number } | null
  /** The theme of the recording. */
  readonly theme: 'dark' | 'light'
  /** Whether it is seen on the page. False in a film, which draws a photograph of it (src/export/cardPhoto.ts). */
  readonly seen: boolean
}
