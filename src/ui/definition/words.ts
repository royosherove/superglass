/**
 * The words of the part "What it needs" on the screen. Its title is the list's (../inspector/partNames.ts); a
 * need's name and how its value is stated are the map's; the answers of its two lists are ./answers.ts's.
 * THIS FILE IMPORTS NOTHING, so that a browser test may read the words from it.
 */

export const ADD_A_NEED = 'Add a need'
/** The row of that list that opens every need beyond the slot's own: those of what it is made of, and those of any slot. */
export const MORE_NEEDS = 'More needs'
/** The last row of the list of "Add a need": a need whose key is typed by hand. */
export const ANOTHER_NEED = 'Type a need…'

/** The row of a need that is typed by hand: the grey word in each field, each field's name, and its two buttons. What a file calls a need's key, a person reads as its name. */
export const KEY = 'Name'
export const KEY_NAME = 'Name of the need'
export const VALUE = 'Value'
export const VALUE_NAME = 'Value of the need'
export const ADD = 'Add'
export const DO_NOT_ADD = 'Do not add this need'

export const removeNeed = (name: string): string => `Remove the need ${name}`

/** The cross of one word of a need that is a list. */
export const removeWord = (word: string): string => `Remove ${word}`

/** Under a need whose value was not changed, because it would have been longer than a shape keeps. `most`: the most letters of a value; `has`: those it would have had. */
export const tooLongSays = (most: number, has: number): string => `A value holds ${most} letters at the most; this one has ${has}. It was not changed.`

/** Under a greyed "Add a need": why no need can be added to these shapes. `most`: the most facts that a shape keeps. */
export const fullSays = (shapes: number, most: number): string =>
  `${shapes === 1 ? 'This shape has' : 'Each of these shapes has'} no room for a need: a shape can have ${most} facts. Remove one first.`

/** The two answers of a need that is a flag. */
export const YES = 'Yes'
export const NO = 'No'

/** The units of time in words, by the unit that a file writes: each is a word that a person may type after a number. */
export const TIME_WORDS: Readonly<Record<string, string>> = { ms: 'milliseconds', s: 'seconds', min: 'minutes', h: 'hours', d: 'days', w: 'weeks', month: 'months', y: 'years' }
/** A unit as the screen says it: a unit of time in a word, every other as a file writes it. */
export const unitWord = (unit: string): string => (Object.hasOwn(TIME_WORDS, unit) ? TIME_WORDS[unit] : unit)

/** The button under the conditions of a gate, and the cross of one. */
export const ADD_A_CONDITION = 'Add a condition'
export const REMOVE_CONDITION = 'Remove this condition'
/** Under a condition's list that was typed and reads as none. */
export const NOT_A_LIST = 'Not taken: write a list, such as [docs, billing].'

export const HOW_MANY = 'How many products'

/** The row in which a slot says what it is, and the cross that takes it back. The list's grey word where nothing is picked is the kit's. */
export const IT_IS = 'It is'
export const REMOVE_IT_IS = 'Remove what it is'
/** Under that list where it rests: why no shape can say what it is. `most`: the most facts that a shape keeps. */
export const noRoomToSay = (shapes: number, most: number): string =>
  `${shapes === 1 ? 'This shape has' : 'Each of these shapes has'} no room to say what it is: a shape can have ${most} facts. Remove one first.`

/** The word under the last row that opens the rarer rows of a slot, and the word that closes them. */
export const MORE = 'More'
export const LESS = 'Less'
export const NAME_IN_THE_FILE = 'Name in the file'
export const FOR_EACH = 'For each'

/** Under the last row: the line over the sentences of what the definition file leaves out of the selected slots, and the line that counts the sentences past those that are shown. */
export const NOT_IN_THE_FILE = 'Not in the definition file:'
export const andMore = (sentences: number): string => `and ${sentences.toLocaleString('en-US')} more`

/** Under the row of who decides at a gate: what the answer means. */
export const WHO_DECIDES_MEANS = 'the most automation that a person allows'
