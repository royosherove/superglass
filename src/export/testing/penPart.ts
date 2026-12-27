import { vi } from 'vitest'
import type * as OnePlace from '../../freehand/on'

/**
 * For the rows of the names that a saved file writes by the pen: they take names as a part by hand, which the
 * one place does not say. `taken: false` gives a row the answer of the one place as it is.
 */
export const penPart = { taken: true }

/**
 * The one place with `nameByHand` answered as `usualLetters` answers it once names are a part by hand; every
 * other export is the real one. `nameByHand` and `freehandNames` count their calls.
 */
export function penPartTaken(real: typeof OnePlace): typeof OnePlace {
  return {
    ...real,
    freehandNames: vi.fn(real.freehandNames),
    nameByHand: vi.fn((plan, names, text) => (penPart.taken ? real.usualLetters(true, plan, names, text) === null : real.nameByHand(plan, names, text))),
  }
}
