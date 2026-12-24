/**
 * What the server and the page both read of the folder in which recordings are kept. The file imports nothing,
 * so that the server reads it without the page.
 */

/** The folder's name in the workspace. */
export const RECORDINGS_FOLDER = '.recordings'

/** The most the head that comes beside a recording may weigh, in bytes, as it is written. */
export const HEAD_MOST_BYTES = 512

/**
 * The header of the request that keeps a recording, in which the head travels as `encodeURIComponent` writes
 * it. In small letters, as a server reads the name of a header.
 */
export const HEAD_HEADER = 'recording-head'

/** The most letters that the head takes in that header: each of its bytes is written as three letters at the most. */
export const HEAD_MOST_WRITTEN = 3 * HEAD_MOST_BYTES

/** How many letters of a drawing's name the head keeps. */
export const NAME_MOST_LETTERS = 80
