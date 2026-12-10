/**
 * The words of the part "What it needs" on the screen. Its title is the list's (../inspector/partNames.ts); a
 * need's name and how its value is stated are the map's; the answers of its two lists are ./answers.ts's.
 * THIS FILE IMPORTS NOTHING, so that a browser test may read the words from it.
 */

export const ADD_A_NEED = 'Add a need'
/** The last row of the list of "Add a need": a need whose key is typed by hand. */
export const ANOTHER_NEED = 'Another need…'

/** The row of a need that is typed by hand: the grey word in each field, each field's name, and its two buttons. */
export const KEY = 'Key'
export const KEY_NAME = 'Key of the need'
export const VALUE = 'Value'
export const VALUE_NAME = 'Value of the need'
export const ADD = 'Add'
export const DO_NOT_ADD = 'Do not add this need'

export const removeNeed = (name: string): string => `Remove the need ${name}`

export const HOW_MANY = 'How many products'

/** Under the row of who decides at a gate: what the answer means. */
export const WHO_DECIDES_MEANS = 'the most automation that a person allows'
