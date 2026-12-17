import { IMPORT_LIMITS } from '../limits'

/** The bounds of a DOT file that are its own. Every other bound is one that all formats share. */
export const DOT_LIMITS = {
  /** Bytes of a file: a larger one is refused before a byte of it is read. The text is decoded once, and a DOT file holds no pictures. */
  fileBytes: 8 * IMPORT_LIMITS.megabyte,
  /** Characters of a label that are kept, counted after its escapes are written out. */
  labelCharacters: IMPORT_LIMITS.labelCharacters,
} as const
