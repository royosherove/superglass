import type { HomeLoopRoomRefused } from '../../geometry/homeLoopRoom'
import type { HomeLoopTrip } from '../../model/homeLoop'
import { LIMITS } from '../../model/validate'
import { loopShapeSays, shapesSay } from '../../ui/chrome/hints'
import type { Barred } from '../../ui/connectTo/words'

/**
 * Every word of "Add a loop": the command's row in the list, why it is greyed, and the dialog that asks which
 * shape the loop goes to. One place, so that the list, the dialog and their tests say the same. A loop that was
 * made is named by the status line, and why none is made is said as a drag says it (src/ui/chrome/hints.ts).
 * And what a drag says once it has laid a loop where shapes stood under the new line.
 */

export const TITLE = 'Add a loop'
export const KEYWORDS = 'make out back return round arch ellipse trip'
/** What the command does with one shape selected, and with two: each short enough for its row. */
export const HINT_ONE = 'From this shape out to another and back: choose it by name'
export const HINT_TWO = 'From the first selected shape out to the second and back'

/** Why the command is greyed: nothing, three shapes or more, or a connector is selected. */
export const SELECT_FIRST = 'Select one shape, or two, first'
/** Why it is greyed with one shape selected: no other shape can be chosen, or a loop runs from it to each already. */
export const NO_END = 'There is no other shape for a loop to go to'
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

/**
 * Hiding one of the two parts of a picked loop. The arch is the trip that stands up in the 3D view and the shadow
 * is the dashed line on the floor, the other trip: the same two words in the flat view, where both lie.
 */
export type LoopPart = 'arch' | 'shadow'

/** The two commands in the list of commands, and the same two as rows of the menu of a loop. */
export const HIDE_TITLE: Record<LoopPart, string> = { arch: 'Hide the arch of the loop', shadow: 'Hide the shadow of the loop' }
export const HIDE_ROW: Record<LoopPart, string> = { arch: 'Hide the arch', shadow: 'Hide the shadow' }
export const HIDE_KEYWORDS = 'show dashed line floor trip'
/** The name of that menu, for whoever cannot see it. */
export const LOOP_MENU = 'Loop menu'

/** Why either is greyed with no loop picked. */
export const PICK_LOOP_FIRST = 'Click a loop first'
/** Why a part cannot be hidden: the other one is. */
export const OTHER_IS_HIDDEN: Record<LoopPart, string> = {
  arch: 'The shadow is hidden: a loop shows at least one of the two.',
  shadow: 'The arch is hidden: a loop shows at least one of the two.',
}

/**
 * The two texts of a picked loop: one command for each trip, which opens the field that types its text on that
 * trip. And what that field is called for whoever cannot see it.
 */
export const TEXT_TITLE: Record<HomeLoopTrip, string> = { out: 'Loop: text on the way out', back: 'Loop: text on the way back' }
export const TEXT_KEYWORDS = 'label words write type say arch shadow'
export const TEXT_FIELD: Record<HomeLoopTrip, string> = { out: 'Loop text, way out', back: 'Loop text, way back' }
/** The row of the menu of a loop that opens its text as Enter does: the text on the way out. */
export const TEXT_ROW = 'Text'

/**
 * What is said once a drag has laid its loop among shapes that stepped aside for it: how many moved, and the
 * key of Undo where it has one. One Undo takes the loop and the moves back together.
 */
export function movedAsideSays(count: number, undo: string | undefined): string {
  return `Moved ${shapesSay(count)} aside for the loop.${undo ? ` ${undo} takes the loop and the moves back.` : ''}`
}

/**
 * Why the shapes under a new loop did not step aside (`HomeLoopRoomRefused`), by the name of the shape that the
 * reason is said of: said once, at the release that laid the loop over them.
 */
export function loopRoomRefusalSays(why: HomeLoopRoomRefused, shape: string): string {
  const name = loopShapeSays(shape)
  const first = `${name.charAt(0).toUpperCase()}${name.slice(1)}`
  switch (why) {
    case 'locked':
      return `${first} is locked and stays under the loop.`
    case 'inert':
      return `${first} is on a layer that is not in use and stays under the loop.`
    case 'zone':
      return `${first} stays in its zone, under the loop.`
    case 'tooMany':
      return 'Too many shapes would have to move aside for the loop: they stay where they are.'
    case 'noPlace':
      return `No free place near ${name}: it stays under the loop.`
    case 'line':
      return `${first} stays under the loop: beside it another loop is in the way.`
  }
}

/**
 * Putting a picked loop back to its plain shape, the one it has by itself: the command in the list of commands,
 * the same as a row of the menu of a loop, and why either is greyed on a loop that was never shaped.
 */
export const PLAIN_TITLE = 'Put the loop back to its plain shape'
export const PLAIN_ROW = 'Put back to its plain shape'
export const PLAIN_KEYWORDS = 'width wider rounder narrower circle reset'
export const PLAIN_ALREADY = 'This loop has its plain shape already'

/**
 * Adding a point that bends a side of the picked loop, for the keyboard: the command in the list of commands, the
 * same as a row of the menu of a loop, and why either is greyed.
 */
export const ADD_POINT_TITLE = 'Add a point to the loop'
export const ADD_POINT_ROW = 'Add a point'
export const ADD_POINT_KEYWORDS = 'bend dot curve soft side corner'
export const BEND_IN_2D = 'Bend a loop in the 2D view'
export const NO_ROOM_FOR_POINT = 'This loop has no room for another point'

/** Said where one point more is asked of a side of a loop than a side holds. */
export const SIDE_FULL = `A side of a loop holds ${LIMITS.loopBends} points at most.`

/**
 * The keys of the point of a picked loop in hand: what a list calls the hidden commands of Delete and of the arrow
 * keys, what the first of them is for, and why they rest.
 */
export const POINT_REMOVE_TITLE = 'Remove the point in hand'
export const pointMoveTitle = (direction: string, big: boolean): string => `Move the point in hand ${direction}${big ? ', big step' : ''}`
export const POINT_IN_HAND_HINT = 'The point of a loop that you last clicked, dragged or added'
export const CLICK_POINT_FIRST = 'Click a point of a loop first'
/** The hidden commands of Tab and Shift+Tab while the picked loop wears a point, and why they rest on a loop that shows none. */
export const POINT_NEXT_TITLE = 'Go to the next point of the loop'
export const POINT_PREVIOUS_TITLE = 'Go to the previous point of the loop'
export const NO_POINT_TO_GO_TO = 'This loop shows no point to go to'
/**
 * What a screen reader is told when another point of the picked loop comes in hand: which it is along the line and
 * of how many. With none in hand: that the point was let go, while the loop stays picked.
 */
export const loopPointHeard = (inHand: number | null, of: number): string => (inHand === null ? 'No point in hand' : `Point ${inHand} of ${of} of the loop, in hand`)

/**
 * Turning a picked loop round, so that it runs from its other shape: the command in the list of commands and the
 * same as a row of the menu of a loop. Why either is greyed is said in the words that stand: those of the other
 * commands of a loop, and those of a loop that the two shapes have already.
 */
export const REVERSE_TITLE = 'Reverse the loop'
export const REVERSE_ROW = 'Reverse'
export const REVERSE_KEYWORDS = 'turn round flip swap direction other way arrowheads'

/**
 * The colour of a picked loop: one command for each of the six colours of loops (`HOME_LOOP_COLORS` of
 * src/model/homeLoop.ts), and the same six as the rows of "Colour" in the menu of a loop, each under its name
 * alone. The names stand in the order of that list. None is the name of a colour of a line: the colours of loops
 * are their own.
 */
export const COLOUR_ROW = 'Colour'
export const LOOP_COLOUR_NAMES = ['Cyan', 'Mint', 'Lilac', 'Rose', 'Peach', 'Azure'] as const
export const colourTitle = (name: string): string => `Loop colour: ${name}`
export const COLOUR_KEYWORDS = 'color recolour recolor paint'
