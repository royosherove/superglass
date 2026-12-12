import { formatCount } from '../../factory/words'
import { NAME } from '../../name.mjs'
import { breaksALine } from '../format'

/**
 * Where packs are to be installed from, as a person typed it: a folder of this computer, or why it is none.
 *
 * Pure: no disk and no home is asked. The text is handed back as it was typed, and whoever asked makes the path
 * of it: a tilde by the person's home, a dot against the folder that they work in.
 */

export const ADDRESS_LIMITS = {
  /** The longest path that a system takes. */
  path: 4096,
} as const

export const ADDRESS_SAYS = {
  noFolder: "Start the folder's path with ./, / or ~, such as ./shapes/uml.",
  share: `${NAME.display} reads folders of this computer. Copy that folder here first.`,
  long: `Write the folder's path on one line of ${formatCount(ADDRESS_LIMITS.path)} characters at the most, without characters that are not seen.`,
} as const

export type PackAddress = { folder: string } | { refused: string }

/** How a folder's path begins: a slash, a backslash, a dot or a tilde, or the letter and colon of a Windows drive. */
const BEGINS_AS_FOLDER = /^(?:[/\\.~]|[A-Za-z]:)/
/** How a folder that another computer shares begins on Windows. */
const SHARED = '\\\\'

/** The folder that was typed, or the sentence that says how one is written. The length is asked before the text is read. */
export function readPackAddress(typed: string): PackAddress {
  if (typed.length > ADDRESS_LIMITS.path || breaksALine(typed)) return { refused: ADDRESS_SAYS.long }
  if (typed.startsWith(SHARED)) return { refused: ADDRESS_SAYS.share }
  return BEGINS_AS_FOLDER.test(typed) ? { folder: typed } : { refused: ADDRESS_SAYS.noFolder }
}
