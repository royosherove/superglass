import { vi } from 'vitest'
import type * as OnePlace from '../../freehand/on'

/**
 * For the rows that hold a name by the pen against the same name printed: `taken: false` has every name of a
 * drawing keep the usual letters, and its lines stay by hand.
 */
export const penPart = { taken: true }

/** The one place with no name by hand while `penPart.taken` is false; every other export is the real one. `nameByHand` and `freehandNames` count their calls. */
export function penPartTaken(real: typeof OnePlace): typeof OnePlace {
  return {
    ...real,
    freehandNames: vi.fn(real.freehandNames),
    nameByHand: vi.fn((plan, names, text) => penPart.taken && real.nameByHand(plan, names, text)),
  }
}
