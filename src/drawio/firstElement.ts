/**
 * The words by which a draw.io file is told and named. This file imports nothing, so that whoever tells such a
 * file by its first bytes, or names the format in a sentence, loads none of the reader.
 */

/** The element that a file begins with: the file with its pages, or one page on its own. */
export const FIRST_ELEMENT = { file: 'mxfile', page: 'mxGraphModel' } as const

/** The format as a sentence names it. */
export const FORMAT = 'draw.io'
