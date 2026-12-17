import { IMPORT_LIMITS } from '../limits'

/** The bounds of the reader of a Gliffy file that are its own. Those that every reader shares stand in `IMPORT_LIMITS`. */
export const GLIFFY_LIMITS = {
  /** Bytes of a file: a larger one is refused before a byte of it is read. The pictures that a file carries are most of its bytes, and they are cut out before the rest is parsed. */
  fileBytes: 32 * IMPORT_LIMITS.megabyte,
  /** Objects that an object stands inside, one in another: a deeper object is not read. */
  parents: 16,
  /** Characters of a `uid` that is asked for its last word. */
  uid: 256,
  /** Characters of the id of a layer. */
  layerId: 64,
  /** Characters of the HTML of a label that are cleaned: a longer one is cut first. */
  labelRead: 65_536,
} as const
