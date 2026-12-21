import type { ExampleRow } from '../../extend/exampleTable'
import type { ExampleFile } from '../../extend/examples'
import { kindOf } from '../../extend/kinds'
import { byItselfHead, everyWay, kindsWithRow, oneOf } from '../../extend/ways'
import type { WayRow } from '../../extend/ways'
import { fileNameParts } from '../../model/fileEnds'
import { NAME } from '../../name.mjs'
import { COPY_PROMPT } from '../connect/words'

/** The words of the dialog that says what a person can add of their own. Its title is the command's (`./guideCommand`). */

/** “a, b and c”. */
function listedInWords(things: readonly string[]): string {
  return things.length < 2 ? things.join('') : `${things.slice(0, -1).join(', ')} and ${things[things.length - 1]}`
}

/** The two lines under the title: what has a row, read from the registry of kinds, and that none of it is code. */
export function guideSays(): string {
  const things = ['packs', ...kindsWithRow().map((kind) => kind.plural.toLowerCase())]
  return `Add your own ${listedInWords(things)}. Each is data: ${NAME.display} runs no code from it.`
}

/** Who makes what a row names. A pack is a folder of files: the agent of the chat writes no file, so its row names no chat. */
export function whoMakesSays(row: Pick<WayRow, 'whoMakes' | 'ask'>): string {
  return row.whoMakes === 'chat' ? `Ask in the chat: “${row.ask}”` : 'Ask an agent of your own that has a terminal, or make it by hand.'
}

/** The one line of a row for what it brings and the chat also makes alone: what to ask there. Its two buttons stand beside it. */
export function byItselfSays(row: Pick<WayRow, 'name' | 'ask'>): string {
  return `${byItselfHead(row)}: ask in the chat “${row.ask}”`
}

/** What a row's button is called for someone who hears it: several open the same manager. */
export const doorFor = (door: string, name: string): string => `${door}: ${name}`

/** The quiet button of a row, by the name that the app's other button of a prompt bears, and for someone who hears it. */
export { COPY_PROMPT }
export const copyFor = (name: string): string => doorFor(COPY_PROMPT, name)

export const CLOSE = 'Close'

/** The small heading over the examples of an open row. */
export const EXAMPLES = 'Examples'

/** The heading over the examples of what the row brings and is also made alone: it names which. */
export const examplesOfSays = (row: Pick<WayRow, 'name'>): string => `${EXAMPLES} of ${oneOf(row)}`

/**
 * One example under an open row: its name, and what it shows and where it is found where the table of examples
 * knows them. `file` where the example is one file of a kind: what a person saves to change it and add it.
 */
export interface RowExample {
  name: string
  shows?: string
  found?: string
  file?: ExampleFile
}

/** The quiet button beside an example that is one file, and for someone who hears it: an open row may have several. */
export const SAVE_EXAMPLE = 'Save as a file'
export const saveFor = (name: string): string => doorFor(SAVE_EXAMPLE, name)

/** The sort of file, as the dialog that asks where it goes names it. */
export const EXTENSION_FILE_SORT = `${NAME.display} extension`

/** Where a file that a person changed is added: the button of File, Extensions. */
const ADD_IT = 'add your changed file with File, Extensions, “Add from a file”'

/** The one message after a save. `file` is the file as a sentence names it. */
export const exampleSavedAs = (file: string): string => `Saved the example as ${file}: ${ADD_IT}.`
export const exampleDownloadedAs = (file: string): string => `Downloaded the example as ${file}: ${ADD_IT}.`
export const exampleNotChanged = (file: string): string => `${file} was not changed. Save the example again to choose where it goes.`
export const exampleDownloadedInstead = (file: string, download: string): string => `${file} could not be written, so the example was downloaded as ${download} instead.`

/** Where an example is found, in a few words: its own sentence where that names a place and nothing to type, else its folder. */
export function foundAt(example: Pick<ExampleRow, 'files' | 'get' | 'typed'>): string {
  return example.typed === undefined ? example.get : `${example.files} in the folder of ${NAME.display}`
}

/** True for a row of the table of examples that is one file of a kind, and no folder. */
const isOneFile = (example: Pick<ExampleRow, 'files'>): boolean => fileNameParts('extension', example.files) !== undefined

/**
 * The examples of the row with this id: those of the table of examples that are of its way. Where the table has
 * none (a kind that code registers: no folder of the app lists its examples), the names that the row itself answers.
 * An example that is one file of a kind is joined by its name with what the registry answers for that kind, and
 * bears that file; of two of one name the first bears it. The table and the maker of the file come with the
 * first row that is opened: a dialog that is read closed loads neither.
 */
export async function examplesOf(way: string): Promise<readonly RowExample[]> {
  const { examples } = await import('../../extend/exampleTable')
  const { exampleFile } = await import('../../extend/examples')
  const shipped = (await kindOf(way)?.examples?.()) ?? []
  const asked = new Set<string>()
  const fileOf = (name: string): Pick<RowExample, 'file'> => {
    if (asked.has(name)) return {}
    asked.add(name)
    const example = shipped.find((one) => one.name === name)
    const file = example === undefined ? null : exampleFile(example)
    return file === null ? {} : { file }
  }
  const listed = (await examples()).filter((example) => example.way === way)
  if (listed.length > 0) return listed.map((example) => ({ name: example.name, shows: example.shows, found: foundAt(example), ...(isOneFile(example) ? fileOf(example.name) : {}) }))
  const named = await everyWay().find((row) => row.id === way)?.examples()
  return (named ?? []).map((name) => ({ name, ...fileOf(name) }))
}

/** Where the files of one are shown, for what a person or an agent of their own writes. The chat makes a kind: its row names no page. */
export function pageSays(row: Pick<WayRow, 'whoMakes' | 'page'>): string | null {
  return row.whoMakes === 'chat' ? null : `How to make one, file by file: ${row.page.file} of the ${NAME.display} skill, the part “${row.page.heading}”.`
}
