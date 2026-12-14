/** A box of the window, in pixels. */
export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** Whether the stage holds the card whole: the one measure by which the card is drawn or not. */
export const heldWhole = (stage: Box, card: Box): boolean => card.left >= stage.left && card.top >= stage.top && card.right <= stage.right && card.bottom <= stage.bottom
