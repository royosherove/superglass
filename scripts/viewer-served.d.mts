/** The most bytes that are read of the line at the root of a site. */
export const ROOT_LINE_BOUND: number
/** The most bytes that are read of a served viewer. */
export const VIEWER_BOUND: number

/** The code that the script ends with for each answer: nought for THE SAME alone. */
export const CODES: { same: 0; older: 1; notTheSame: 2; notThere: 3; usedWrongly: 4 }

/** A text that a site sent, as it may be printed: to a bound of length, every mark that is no letter, digit, dot, dash, underscore or slash as a question mark. */
export function shown(text: string): string

/** The ref and the commit that the line at the root of a site names, or null where the text is not the line that the Pages workflow writes for the viewer. */
export function rootLine(text: string): { ref: string; commit: string } | null

/**
 * How many commits lie between the commit that a site names and the commit held against: nought for the commit
 * itself, a count where the first is an ancestor of the second, and otherwise the words that say why nothing
 * is counted. Anything but two commits of 40 small hexadecimal letters is a TypeError: git is not started.
 */
export function commitsBetween(checkout: string, named: string, head: string): number | 'is not known in this checkout' | 'is no ancestor of the commit of this checkout'

/** Asks an address once, within so many seconds, and gives the chunks of its answer as they come. */
export type Ask = (address: string, seconds: number) => Promise<AsyncIterable<Uint8Array> | Iterable<Uint8Array>>

/**
 * The one line that the script says for its arguments, and the code that it ends with. The site is held against
 * the checkout that the script stands in, and an address is asked over the network, unless others are handed.
 */
export function said(args: readonly string[], checkout?: string, ask?: Ask): Promise<{ line: string; code: number }>
