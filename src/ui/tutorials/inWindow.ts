/**
 * UNDER A POINTER THAT RESTS ON IT THE TUTORIAL'S CARD STANDS IN THE WINDOW. The stage
 * cuts what floats on it at its own edge, and a list that opens under the drawing takes the stage's foot: a card
 * that stood there would be cut away from under the pointer, and the next press of "Do it for me" would land on
 * that list. So for as long as the pointer rests on it the card wears a mark and the stage's corner, and the
 * sheet (./tutorials.css) draws it at the same place of the window, over whatever opened there.
 */

/** The mark the card wears while it stands in the window, and the properties that hand the stage's corner to the sheet. */
export const IN_WINDOW = { mark: 'data-in-window', left: '--tutorial-stage-left', top: '--tutorial-stage-top' } as const

/** Lays the mark with the stage's corner in the window; null lifts it, and the card stands on the stage again. */
export function standInWindow(card: HTMLElement, corner: { left: number; top: number } | null): void {
  card.toggleAttribute(IN_WINDOW.mark, corner !== null)
  if (corner === null) {
    card.style.removeProperty(IN_WINDOW.left)
    card.style.removeProperty(IN_WINDOW.top)
    return
  }
  card.style.setProperty(IN_WINDOW.left, `${corner.left}px`)
  card.style.setProperty(IN_WINDOW.top, `${corner.top}px`)
}
