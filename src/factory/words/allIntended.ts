/**
 * The words of marking every listed finding as intended at once: the command, the line of Build's dock with its
 * button, why the command is greyed, and what is said after a press. A file with no import of its own: the
 * dock, the command and the browser tests read it alike.
 */

export const MARK_ALL_ID = 'build.intendedAll'

export const MARK_ALL_TITLE = 'Mark all findings as intended'

/** Under the title in the list of commands. */
export const MARK_ALL_HINT = 'Written on their shapes: the list stops saying them'

/** Why the command is greyed while the list shows findings and none of them can be left as it is. */
export const NONE_CAN_BE_LEFT = 'Fix what is listed: none of it can be left as it is'

/** The button of the dock's line. */
export const MARK_ALL = 'Mark all as intended'

const counted = (count: number): string => count.toLocaleString('en-US')

/** The line above the list of Build's dock: how many of the listed findings can be left as they are. Said from two on. */
export function canBeLeftWords(count: number): string {
  return `${counted(count)} listed findings can be left as they are.`
}

/** The button's name for a reader of the screen, which hears it apart from its line: what a press marks. */
export function markAllName(count: number): string {
  return `${MARK_ALL}: ${counted(count)} listed findings`
}

/**
 * What is said once after the press: how many findings were marked, how many are still listed where some are,
 * and last the way back. `undoHint` is the key of Undo as a sentence carries it (" (Ctrl+Z)"), or nothing.
 */
export function markedAllSaid(marked: number, stillListed: number, undoHint: string): string {
  const said = `Marked ${marked === 1 ? '1 finding' : `${counted(marked)} findings`} as intended.`
  const left = stillListed > 0 ? ` ${counted(stillListed)} ${stillListed === 1 ? 'is' : 'are'} still listed.` : ''
  return `${said}${left} Undo${undoHint} brings ${marked === 1 ? 'it' : 'them'} back.`
}
