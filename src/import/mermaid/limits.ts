import { IMPORT_LIMITS } from '../limits'

/** The bounds of a Mermaid file of its own; the others are those that every format shares. */
export const MERMAID_LIMITS = {
  /** A larger file is refused before a byte of it is read. */
  fileBytes: IMPORT_LIMITS.megabyte,
  /** Characters of the id of a node: a statement with a longer one is not read. */
  id: 200,
} as const
