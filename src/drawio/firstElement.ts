/**
 * The element that a draw.io file begins with: the file with its pages, or one page on its own. This file imports
 * nothing, so that whoever tells such a file by its first bytes reads the two words here.
 */
export const FIRST_ELEMENT = { file: 'mxfile', page: 'mxGraphModel' } as const
