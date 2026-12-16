import { quoted } from '../src/api/labelSaid'
import { sizeWords } from '../src/files/words'
import type { ListedCopy } from './linkedCopies'

/**
 * The kept copies of linked diagrams as a program reads them: the lines that `GET /api/linked` answers as
 * `text`, and that the command line says of a folder where no server runs. Every word of the folder is a
 * stranger's: a host is said in quotation marks that it cannot close, on its own line, and the time is
 * written anew, never passed on as the letters of a file.
 */

/** The app's command that lists the kept copies, by its title there (`COPY_COMMANDS.list` of src/ui/linked/words.ts, which the server may not read). */
export const LIST_COMMAND = 'Kept copies of linked diagrams…'

/** The most letters that the name of a host can have. */
const MOST_HOST = 253

/** Whether this running server downloaded a copy. One that it did not may be a person's own download from before the server started: what is said is what was not checked. */
const WHOSE = {
  here: 'this running server downloaded it.',
  folder: 'the host and the time are what the folder says. This running server did not download this copy and checked no address.',
} as const
const NO_COPIES = 'This workspace keeps no copy of a linked diagram.'
const MORE = 'The folder holds more than was looked at: this list is not whole.'
const WHO_FORGETS = `Only a person can forget a copy: in the app, choose “${LIST_COMMAND}” in the list of commands.`

/** What `listCopies` answers, as lines: a head, one line for each copy with the newest download first, and after copies where a person forgets one. */
export function copiesSaid({ copies, more }: { copies: readonly ListedCopy[]; more: boolean }): string {
  const rows = copies
    .map((copy) => ({ copy, at: Date.parse(copy.fetched) }))
    .filter(({ at }) => !Number.isNaN(at))
    .sort((a, b) => b.at - a.at)
    .map(({ copy, at }) => `- ${quoted(copy.host, MOST_HOST)}, downloaded ${new Date(at).toISOString()}, ${sizeWords(copy.bytes)}: ${WHOSE[copy.fetchedHere ? 'here' : 'folder']}`)
  const head = rows.length > 0 ? `Kept copies of linked diagrams in this workspace, the newest download first (${rows.length}):` : NO_COPIES
  return [head, ...rows, ...(more ? [MORE] : []), ...(rows.length > 0 ? [WHO_FORGETS] : [])].join('\n')
}
