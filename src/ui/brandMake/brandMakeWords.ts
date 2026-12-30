/** The words of the window that makes a brand of the drawing. A name is handed in as `brandCalled` says it. */

export const WINDOW_TITLE = 'Make a brand of this drawing'
export const WINDOW_SAYS = 'The workspace keeps its look under a name, and every other drawing can wear it.'
export const NAME = 'Name'
export const TAKES = 'It takes'
export const LEAVES = 'It leaves'
export const CANCEL = 'Cancel'
export const MAKE = 'Make the brand'
export const REPLACE = 'Replace it'
export const NOTHING_TO_TAKE = 'This drawing wears the usual look, so there is nothing to take yet. Colour it first.'
export const NO_ANSWER = 'The workspace does not answer. Nothing was kept.'

export const TAKEN = 'The workspace has a file under this name already, and it is not in the list of brands. Nothing was kept: take another name.'

const NO_UNDO = 'A brand that is replaced does not come back with Undo.'

/** The brand whose place a new one of the same name would take. */
export interface BrandStands {
  id: string
  /** How many brands have the name; this is the first of them. */
  named: number
  /** Why it cannot be read, where it cannot: its pictures are then lost with it. */
  unreadable?: string
  /** The names of its pictures that are lost with it: together its pictures are too much work to be read. */
  lost?: string[]
}

/** What the button "Replace it" would replace: by its id where two brands have the name, and where it cannot be read. */
export function standsSaid(name: string, { id, named, unreadable, lost = [] }: BrandStands): string {
  const gone = lost.length === 0 ? '' : ` Its pictures are too heavy to be read together, so ${lost.length === 1 ? 'this one is' : 'these are'} lost if you replace it: ${lost.map((one) => `“${one}”`).join(', ')}.`
  if (unreadable !== undefined) return `There is a brand with the id “${id}” already, and it cannot be read. Another name keeps its file. If you replace it, a logo in it is lost, and Undo does not bring it back. What is wrong with it: ${unreadable}`
  if (named > 1) return `There are ${named} brands “${name}” already. “${REPLACE}” takes the one with the id “${id}”. Another name keeps them all.${gone} ${NO_UNDO}`
  return `There is a brand “${name}” already. Another name keeps both.${gone} ${NO_UNDO}`
}
export const logoSaid = (label: string): string => (label === '' ? 'Its logo is the selected picture' : `Its logo is the selected picture, “${label}”`)
export const moreSaid = (count: number): string => `and ${count} more`
/** Said once it is kept. */
export const madeSaid = (name: string): string => `The brand ${name} is kept in the workspace, and this drawing wears it.`
