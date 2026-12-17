import { IMPORT_LIMITS } from '../limits'

/** The bounds of a D2 file that are its own. The ones that every format shares are `IMPORT_LIMITS`. */
export const D2_LIMITS = {
  /** Bytes of a file: a larger one is refused before it is read. It is text with no picture in it. */
  fileBytes: 4 * IMPORT_LIMITS.megabyte,
  /** Characters of one step of a key: an entry with a longer step is not read. */
  step: 256,
  /** Steps of one key: an entry with more is not read. As many as name a shape in the deepest zone from the board. */
  steps: IMPORT_LIMITS.zonesDeep + 1,
  /** Signs of the fence of a block string: a longer fence is damaged. */
  fence: 16,
  /**
   * Keys, and connections, that one file may name. Whether a key is a shape, a row of a table or taken away again
   * is known at the end of the file alone, so every key is kept until then: a file that names more is refused.
   */
  named: 20_000,
} as const
