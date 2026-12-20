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
  /** Lines of fields and methods that a box keeps under its name: the first ones, so that they stand inside the deepest box of the layout. */
  memberLines: 20,
  /** Characters of one field or method that a box keeps: the first ones. */
  memberCharacters: 200,
  /** Arguments of a line that calls a macro: a line with more draws nothing and is counted as not read. */
  macroArguments: 16,
} as const
