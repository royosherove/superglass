/** The words of the window that makes a brand of the drawing. */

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

export const standsSaid = (name: string): string => `There is a brand “${name}” already. Another name keeps both. A brand that is replaced does not come back with Undo.`
export const logoSaid = (label: string): string => (label === '' ? 'Its logo is the selected picture' : `Its logo is the selected picture, “${label}”`)
export const moreSaid = (count: number): string => `and ${count} more`
/** Said once it is kept. */
export const madeSaid = (name: string): string => `The brand ${name} is kept in the workspace, and this drawing wears it.`
