import type { ExampleRow } from '../../extend/exampleTable'
import { byItselfHead, everyWay, kindsWithRow, oneOf } from '../../extend/ways'
import type { WayRow } from '../../extend/ways'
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

/** One example under an open row: its name, and what it shows and where it is found where the table of examples knows them. */
export interface RowExample {
  name: string
  shows?: string
  found?: string
}

/** Where an example is found, in a few words: its own sentence where that names a place and nothing to type, else its folder. */
export function foundAt(example: Pick<ExampleRow, 'files' | 'get' | 'typed'>): string {
  return example.typed === undefined ? example.get : `${example.files} in the folder of ${NAME.display}`
}

/**
 * The examples of the row with this id: those of the table of examples that are of its way. Where the table has
 * none (a kind that code registers: no folder of the app lists its examples), the names that the row itself answers.
 * The table comes with the first row that is opened: a dialog that is read closed loads none of it.
 */
export async function examplesOf(way: string): Promise<readonly RowExample[]> {
  const { examples } = await import('../../extend/exampleTable')
  const listed = (await examples()).filter((example) => example.way === way)
  if (listed.length > 0) return listed.map((example) => ({ name: example.name, shows: example.shows, found: foundAt(example) }))
  const named = await everyWay().find((row) => row.id === way)?.examples()
  return (named ?? []).map((name) => ({ name }))
}

/** Where the files of one are shown, for what a person or an agent of their own writes. The chat makes a kind: its row names no page. */
export function pageSays(row: Pick<WayRow, 'whoMakes' | 'page'>): string | null {
  return row.whoMakes === 'chat' ? null : `How to make one, file by file: ${row.page.file} of the ${NAME.display} skill, the part “${row.page.heading}”.`
}
