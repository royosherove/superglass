import { create } from 'zustand'
import { browserKey, savedTabJson, saveTabJson } from '../../store/browserMemory'

/**
 * Whether the card that steps a piece of work shows its two lines more under its first: what is being done to
 * the piece of work, and what it has waited and cost. The card comes folded, as one row at the stage's foot, so
 * that the drawing keeps its room; the arrow at the row's end opens the two lines and folds them again. The
 * tab keeps which, for every drawing, as it keeps that the card was put away.
 */

const OPEN_KEY = browserKey('stepCardOpen')

export const useCardOpen = create<{ open: boolean }>()(() => ({ open: savedTabJson(OPEN_KEY) === true }))

/** Opens the card's two lines more, or folds them again. */
export function setCardOpen(open: boolean): void {
  useCardOpen.setState({ open })
  saveTabJson(OPEN_KEY, open)
}
