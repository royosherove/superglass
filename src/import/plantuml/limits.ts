import { IMPORT_LIMITS } from '../limits'

/** The bounds of the reader of a PlantUML file that are its own. What every reader shares stands in `IMPORT_LIMITS`. */
export const PLANTUML_LIMITS = {
  /** Bytes of a file: a larger one is refused before a byte of it is read. */
  fileBytes: 2 * IMPORT_LIMITS.megabyte,
  /** Lines of a file: one with more is refused whole. */
  lines: 50_000,
  /** Characters of a line: a longer line is not read, and counted. */
  lineCharacters: 16_384,
  /** Characters of a name that a link names a shape by: a longer one names nothing. */
  name: 200,
} as const
