/**
 * A file's name as a stranger may choose one, for the rows of the sentences that say a file's name: of the greatest
 * length that a file system gives a name (255 units), with a mark that turns the direction of the words after it,
 * the mark that ends its reach and a separator of lines before its letters.
 */
const HEAD = 'invoice\u202egpj.exe\u202c\u2028'
export const strangersName = (ending: string): string => `${HEAD}${'a'.repeat(255 - HEAD.length - ending.length)}${ending}`

/** That name as a sentence says it: on one line, without those marks, cut as a shape's name is, between quotation marks. */
export const STRANGERS_NAME_SAID = `“invoicegpj.exe ${'a'.repeat(24)}…”`

/** That name as a row of a list says it, which is a label and no sentence: 80 characters of it, on one line, with no marks around it. */
export const STRANGERS_NAME_LABEL = `invoicegpj.exe ${'a'.repeat(64)}…`

/** That name where it is the one file that its sentence names (the opener's, Save's, the sentence of where the work is kept): 80 characters of it, between quotation marks. */
export const STRANGERS_NAME_ALONE = `“${STRANGERS_NAME_LABEL}”`

/** What a sentence that says such a name holds no more: the marks of direction, and whatever ends a line. */
export const TURNS_OR_BREAKS = /[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c\u2028\u2029\n\r]/
