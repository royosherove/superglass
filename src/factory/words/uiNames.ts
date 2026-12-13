/**
 * What the window's two interfaces are called in every sentence that names one: the interface the app opens in,
 * with every bar and panel, and the simple one. Each name is spelled here and nowhere else: the words of the
 * switch between the two (./shellSwitch.ts) and of the simple UI's lines (./leanLines.ts) are made of them, so
 * a name changes in this file alone. No import: the file is words.
 */

/** The one word of the interface the app opens in: its bars are "the advanced bars". */
export const FULL = 'advanced'

/** That interface, as a sentence names it. */
export const FULL_UI = `${FULL} UI`

/** The second interface, as a sentence names it. */
export const SIMPLE_UI = 'simple UI'

/** Words as they begin a sentence or stand on a button: the first letter a capital. */
export const leading = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1)
