import { nameInMarksWhole } from '../api/labelSaid'
import { nameKey } from '../model/shapeFilter'
import type { RunOfWords } from './explained'
import type { Found, Run } from './find'

/**
 * Every word a person reads of an item that was found: what its row says, in the list of commands and in the
 * dialog "Go to" alike, and the sentences of the list about what is on the drawing. One place, so that the two
 * say the same and their tests read the words from here.
 */

/** The heading over the items in the list of commands. */
export const ON_THIS_DRAWING = 'On this drawing'
/** The heading over what is found in the document's other drawings: from the top drawing every one of them is inside a shape. */
export const INSIDE_SHAPES = 'Inside shapes'
export const IN_OTHER_DRAWINGS = 'In other drawings'
/** The heading over the commands where the items lead, and over the rest of them where one command leads. */
export const COMMANDS = 'Commands'
export const MORE_COMMANDS = 'More commands'
/** What Enter does to an item: at the end of its row, and in the list's foot while an item is in hand. */
export const GO_TO = 'Go to'
/** What a row says before the words of an explanation that found its shape. */
export const EXPLANATION = 'explanation:'
/** What a row says of a shape that has no text of its own: it is called by what it is. */
export const NO_NAME = 'No name'
/** The list's field, where it also finds what is on the drawing. */
export const TYPE_ANYTHING = 'Type a command, a shape to add, or a name on this drawing'

/** The heading where more are found than are listed: "On this drawing: 5 of 23". */
export function onThisDrawing(shown: number, total: number): string {
  return total > shown ? `${ON_THIS_DRAWING}: ${shown} of ${total}` : ON_THIS_DRAWING
}

/** What was found in the document's other drawings: how many, and whether the open drawing is itself a diagram inside a shape. */
export interface Elsewhere {
  total: number
  fromInside: boolean
}

/** The heading over what is found in the other drawings: "Inside shapes", and "Inside shapes: 3 of 7" where more are found than are listed. */
export function elsewhereSays({ total, fromInside }: Elsewhere, shown: number): string {
  const heading = fromInside ? IN_OTHER_DRAWINGS : INSIDE_SHAPES
  return total > shown ? `${heading}: ${shown} of ${total}` : heading
}

/** The last row under the items where more are found than are listed: it opens the dialog with what was typed. */
export function allOfThem(total: number): string {
  return `All ${total}: ${GO_TO}…`
}

/** The last row under what is found in the other drawings where more are found than are listed: it lists them all, in the same list. */
export function allOfThemHere(total: number): string {
  return `All ${total}…`
}

/** The list where nothing is found. */
export function nothingMatches(typed: string): string {
  return `No command and nothing on this drawing matches “${typed.trim()}”`
}

/** How many are in the other drawings, in the list's count: "3 inside shapes", "1 in another drawing". */
function elsewhereCount({ total, fromInside }: Elsewhere): string {
  if (fromInside) return `${total} ${total === 1 ? 'in another drawing' : 'in other drawings'}`
  return `${total} ${total === 1 ? 'inside a shape' : 'inside shapes'}`
}

/**
 * The list's count: "39 commands, 3 on this drawing, 2 inside shapes", each part only where something was found
 * there; "39 matches" where nothing of the document is found; and nothing at rest, before anything is typed.
 * @param elsewhere what was found in the document's other drawings; absent where nothing was
 */
export function countSays(commands: number, items: number, searching: boolean, elsewhere?: Elsewhere): string {
  const found = [items > 0 ? `${items} on this drawing` : '', elsewhere ? elsewhereCount(elsewhere) : ''].filter(Boolean)
  if (found.length > 0) return [`${commands} ${commands === 1 ? 'command' : 'commands'}`, ...found].join(', ')
  return searching ? `${commands} ${commands === 1 ? 'match' : 'matches'}` : ''
}

/** Under a list where more are found than are drawn. */
export function andMore(more: number): string {
  return `and ${more} more: type more of the name`
}

/** The dialog where nothing is found. */
export function nothingCalled(typed: string): string {
  return `Nothing here is called “${typed.trim()}” or is that kind of shape.`
}

/** What the last row under the items does, in the line under the list. */
export const ALL_OPENS = 'Opens “Go to” with every one of them, to choose from'

/** What the last row under what is found in the other drawings does, in the line under the list. */
export const ALL_LISTS_HERE = 'Lists every one of them here'

/** What Enter does to that row, beside the key in the list's foot. */
export const SHOW_ALL = 'Show all'

/** Where an item of another drawing is, as its row says it: "in Inside an agent". */
const inDrawing = (name: string): string => `in ${name}`

/** "1st", "2nd", "3rd", "11th", "22nd". */
function nth(n: number): string {
  const tens = n % 100
  const end = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${end}`
}

export interface RowSays {
  /** What the item is called: its name, else what it is. */
  name: string
  /** The typed parts of `name`. */
  runs: readonly Run[]
  /** The name it starts with or what it is, in the words that found it, where the name does not show why it is listed: said after "also:". */
  also?: string
  /** The run of words of its explanation that found it, with the typed part: said after "explanation:". */
  explained?: RunOfWords
  /** For an item of another drawing, which drawing it is in; what it is and its layer; what tells it from another of its name (its place among them and what leads into it); why it cannot be gone to as usual. */
  about: string
  /** Why it cannot be gone to as usual, by itself: read out with the row's name (`namedAloud`). */
  why?: string
}

/** What a row says after its name, as one line: the words that found it, then what it is and where. */
export function afterName({ also, explained, about }: Pick<RowSays, 'also' | 'explained' | 'about'>): string {
  return [also === undefined ? '' : `also: ${also}`, explained === undefined ? '' : `${EXPLANATION} “${explained.said}”`, about].filter(Boolean).join(' · ')
}

/** A row's words in full, for the line under the list: the row itself cuts them to the room it has. */
export function inFull(says: RowSays): string {
  return [says.name, afterName(says)].filter(Boolean).join(' · ')
}

/**
 * The name of a found item's row for a screen reader: the item's name and its kind of shape; the kind alone
 * where the item has no name or kept its kind's; for an item of another drawing, which drawing it is in; then,
 * as a sentence of its own, why it cannot be gone to as usual (a row that has a name is read by it alone: a
 * greyed row would not say why). The row's other words are for the eye, and run together when they are read
 * out as one.
 */
export function namedAloud({ item }: Found, why?: string): string {
  const called = item.name === '' || item.key === nameKey(item.what) ? item.what : `${item.name}, ${item.what}`
  const named = item.where ? `${called}, ${inDrawing(item.where.name)}` : called
  return why === undefined ? named : `${named}. ${why}`
}

/**
 * What the row of a found item says.
 * @param reason why it cannot be gone to, or is not in hand, in the app's own words; absent for an item in hand
 */
export function rowSays({ item, runs, also, explained }: Found, reason?: string): RowSays {
  const named = item.name !== ''
  // A row is called by what it is where it has no name, and never says the same words twice.
  const said = also !== undefined && nameKey(also) !== nameKey(named ? item.name : item.what) ? also : undefined
  const same = (words: string | undefined): boolean => words !== undefined && nameKey(words) === nameKey(item.what)
  const what = !named ? NO_NAME : same(said) || same(item.name) ? '' : item.what
  const place = item.of > 1 ? `${nth(item.nth)} of ${item.of}` : ''
  const after = item.after === '' ? '' : `after ${nameInMarksWhole(item.after)}`
  return {
    name: named ? item.name : item.what,
    runs: named ? runs : [],
    ...(said !== undefined ? { also: said } : {}),
    ...(explained ? { explained } : {}),
    about: [item.where ? inDrawing(item.where.name) : '', what, item.layer, place, after, reason ?? ''].filter(Boolean).join(' · '),
    ...(reason ? { why: reason } : {}),
  }
}
