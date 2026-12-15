import { LIMITS, mostFileBytes } from '../src/model/validate'

/**
 * The most bytes that a diagram's file holds. The model holds a diagram's text to a count of characters, and a
 * character takes three bytes of UTF-8 at the most: a file of more bytes holds no text that the model takes.
 */
export const DIAGRAM_FILE_BYTES = mostFileBytes(LIMITS.text)
