import { IMPORT_LIMITS } from '../limits'

/** The bounds of a sequence diagram of its own; the others are those that every format shares. */
export const SEQUENCE_LIMITS = {
  /**
   * Participants, and pairs of a sender and a receiver, that are drawn: a shape for each participant and a
   * connector for each pair. A sequence with more of either is refused whole, and no pair is kept past the bound.
   */
  drawnOfEach: IMPORT_LIMITS.laidOfEach,
} as const
