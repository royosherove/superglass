import { UNSEEN } from '../../src/api/factoryText'

/**
 * A text of a server's answer as it may stand inside a line of the command's own: on one line, and no longer
 * than its bound. `start` and `doctor` can be pointed at any server, so a name, a note, a sentence or a folder
 * of an answer is held here before a line is made of it. Each bound stands above what the app's own server says.
 */

/** The most letters of an agent's name, of its version and of the name of the place where a server runs. */
export const MOST_NAME = 80
/** The most letters of the server's sentence about an agent: its longest names a program by a path of 1,000 letters. */
export const MOST_NOTE = 1100
/** The most letters of a folder: the longest path that a system names. */
export const MOST_PATH = 32_767
/** The most letters of the server's sentence about its file of agents, which can name the path of that file twice. */
export const MOST_SETTINGS = 2 * MOST_PATH + 2000
/** The most letters of the address that people sign in at. */
export const MOST_ADDRESS = 2048

/** The first letters of a text, counted by letters: a letter outside the first plane is one. */
export const cut = (text: string, most: number): string => Array.from(text).slice(0, most).join('')

/** A text on one line: without a line break, a tab or any other mark that nobody sees, and cut. */
export const onOneLine = (text: string, most: number): string => cut(text.replace(UNSEEN, ''), most)
