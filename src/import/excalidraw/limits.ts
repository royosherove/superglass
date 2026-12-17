import { FILE_LIMITS } from '../../files/limits'
import type { JsonCut } from '../placed/json'

/** The bounds of the Excalidraw reader's own. What every reader shares stands in `IMPORT_LIMITS`. */
export const EXCALIDRAW_LIMITS = {
  /** A larger file is refused before a byte of it is read. */
  fileBytes: FILE_LIMITS.file,
  /** The most points of one line that are parsed. A longer run is handwriting, which is not drawn: it is cut out before the parser. */
  points: 64,
} as const

/** What is cut out of a file before it is parsed: the pictures that it carries, and every long run of points. */
export const CUTS: readonly JsonCut[] = [
  { key: 'files', depth: 1 },
  { key: 'points', over: EXCALIDRAW_LIMITS.points },
]
