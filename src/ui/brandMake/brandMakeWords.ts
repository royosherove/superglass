/** The words of the window that makes a brand of the drawing. What names a brand or a picture is in ./brandSayings.ts. */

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

export const moreSaid = (count: number): string => `and ${count} more`
/** Said once it is kept. */
export const madeSaid = (name: string): string => `The brand ${name} is kept in the workspace, and this drawing wears it.`
