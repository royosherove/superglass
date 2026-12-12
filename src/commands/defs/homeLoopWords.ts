import type { Barred } from '../../ui/connectTo/words'

/**
 * Every word of "Add a loop": the command's row in the list, why it is greyed, and the dialog that asks which
 * shape the loop goes to. One place, so that the list, the dialog and their tests say the same. A loop that was
 * made is named by the status line, and why none is made is said as a drag says it (src/ui/chrome/hints.ts).
 */

export const TITLE = 'Add a loop'
export const KEYWORDS = 'make out back return round arch ellipse trip'
/** What the command does with one shape selected, and with two: each short enough for its row. */
export const HINT_ONE = 'From this shape out to another and back: choose it by name'
export const HINT_TWO = 'From the first selected shape out to the second and back'

/** Why the command is greyed: nothing, three shapes or more, or a connector is selected. */
export const SELECT_FIRST = 'Select one shape, or two, first'
/** Why it is greyed with a zone among the selected. */
export const NOT_A_ZONE = 'A zone cannot have a loop: select a shape'
/** Why it is greyed with one shape selected: no other shape can be chosen, or a loop runs from it to each already. */
export const NO_END = 'There is no other shape for a loop to go to'
/** Why it is greyed in the 3D view. */
export const IN_2D = 'Loops are added in the 2D view: switch to it first'
/**
 * Why it is greyed while presenting.
 * @param key the key that stops presenting, as a hint says a key: empty where it has none
 */
export const stopPresentingFirst = (key: string): string => `Stop presenting${key} first`

/** The dialog that asks which shape the loop goes to: its title, its field, and what Enter does. */
export function dialogTitle(name: string): string {
  return `Add a loop from ${name} to…`
}
export const SEARCH = 'Type the name of the shape the loop goes to'
export const ENTER_ADDS = 'Add'
/** What Enter does where the very name typed is of a shape that cannot be chosen. */
export const ADDS_NOTHING = 'Enter adds nothing'

/** Why a shape that a loop already runs to from the shape in hand cannot be chosen. */
export function loopAlready(from: string, to: string): Barred {
  return { row: 'Has a loop from here already', why: `${from} already has a loop to ${to}` }
}

/** Why a zone cannot be chosen. */
export function isAZone(name: string): Barred {
  return { row: 'A zone cannot have a loop', why: `${name} is a zone` }
}
