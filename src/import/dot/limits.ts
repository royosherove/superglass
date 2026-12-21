import { IMPORT_LIMITS } from '../limits'

/** The bounds of a DOT file that are its own. Every other bound is one that all formats share. */
export const DOT_LIMITS = {
  /** Bytes of a file: a larger one is refused before a byte of it is read. The text is decoded once, and a DOT file holds no pictures. */
  fileBytes: 8 * IMPORT_LIMITS.megabyte,
  /** Characters of a label that are kept, counted after its escapes are written out. */
  labelCharacters: IMPORT_LIMITS.labelCharacters,
  /** How many signs of a label are read for each character that may be kept: its braces, ports and tags are no words, and neither is an escape that stands for nothing. */
  labelRead: 10,
  /** Signs of a number that are read: a longer one is no number. */
  numberSigns: 32,
  /** Units of the drawing to a point of the file, for places and sizes alike: a node of the usual size of Graphviz stands a little smaller than an ellipse of the app. */
  unitsAPoint: 2,
  /** Points to an inch: a file says the sides of a node in inches. */
  pointsAnInch: 72,
} as const
