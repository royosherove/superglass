/**
 * What the server and the page both read of the folder in which recordings are kept. The file imports nothing,
 * so that the server reads it without the page.
 */

/** The folder's name in the workspace. */
export const RECORDINGS_FOLDER = '.recordings'

/** The most the head that comes beside a recording may weigh, in bytes, as it is written. */
export const HEAD_MOST_BYTES = 512

/** How many letters of a drawing's name the head keeps. */
export const NAME_MOST_LETTERS = 80
