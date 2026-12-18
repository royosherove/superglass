import { IMPORT_LIMITS } from '../limits'

/** The bounds of a Markdown file of its own. A block is read by the reader of its format, within that format's bounds. */
export const MARKDOWN_LIMITS = {
  /** A larger file is refused before a byte of it is searched. */
  fileBytes: 4 * IMPORT_LIMITS.megabyte,
  /** Fenced blocks of a format of the list that are counted: the search ends at the last of them. */
  blocksCounted: 1_000,
  /** Blocks that are handed to a reader, in their order, until one opens. */
  blocksTried: 8,
} as const
