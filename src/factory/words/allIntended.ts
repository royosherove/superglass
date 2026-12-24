/**
 * The words of marking every listed finding as intended at once: the command, the line of Build's dock with its
 * button, why the command is greyed, what is said after a press, and what the operation of an agent answers. A
 * file with no import of its own: the dock, the command, the operation and the browser tests read it alike.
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

const findingsCounted = (count: number): string => (count === 1 ? '1 finding' : `${counted(count)} findings`)

/** What the saying of the press and the answer of the operation both begin with. */
const markedWords = (marked: number): string => `Marked ${findingsCounted(marked)} as intended`

/**
 * What is said once after the press: how many findings were marked, how many are still listed where some are,
 * and last the way back. `undoHint` is the key of Undo as a sentence carries it (" (Ctrl+Z)"), or nothing.
 */
export function markedAllSaid(marked: number, stillListed: number, undoHint: string): string {
  const said = `${markedWords(marked)}.`
  const left = stillListed > 0 ? ` ${counted(stillListed)} ${stillListed === 1 ? 'is' : 'are'} still listed.` : ''
  return `${said}${left} Undo${undoHint} brings ${marked === 1 ? 'it' : 'them'} back.`
}

/** What the operation of an agent says where no finding stands under To fix. */
export const NOTHING_LISTED = 'Nothing is listed to fix'

/** How many findings stay under To fix after the operation of an agent, by why each stays: the sorts add up to what stays. */
export interface StayToFix {
  /** It will not run. */
  wontRun: number
  /** It is about a scenario, not about a shape. */
  scenario: number
  /** One of its shapes holds as many facts as a file keeps: the mark has no room. */
  full: number
  /** Every other: nothing leaves it as it is. */
  other: number
}

/** The sorts that have a finding, each with its count. `mostFacts`: how many facts a file keeps on one shape. */
function staySorts(stay: StayToFix, mostFacts: number): string {
  return [
    stay.wontRun > 0 ? `${counted(stay.wontRun)} will not run` : '',
    stay.scenario > 0 ? `${counted(stay.scenario)} about a scenario` : '',
    stay.full > 0 ? `${counted(stay.full)} at a shape that holds ${counted(mostFacts)} facts, as many as a file keeps` : '',
    stay.other > 0 ? `${counted(stay.other)} that cannot be left as ${stay.other === 1 ? 'it is' : 'they are'}` : '',
  ]
    .filter(Boolean)
    .join(', ')
}

/**
 * The one sentence that the operation of an agent answers: how many findings it marked on how many shapes and,
 * where some stay under To fix, how many and why, in counts. Where it marked nothing: why. `notListed` is why
 * nothing stands under To fix, said where nothing does. No name of a shape and no sentence of a finding.
 */
export function markedByOperationSaid(marked: number, shapes: number, stay: StayToFix, mostFacts: number, notListed: string): string {
  const staying = stay.wontRun + stay.scenario + stay.full + stay.other
  const sorts = staySorts(stay, mostFacts)
  if (marked === 0) return `${staying === 0 ? notListed : `${NONE_CAN_BE_LEFT} (${findingsCounted(staying)}: ${sorts})`}, so nothing was marked.`
  const on = `${markedWords(marked)} on ${shapes === 1 ? '1 shape' : `${counted(shapes)} shapes`}`
  return staying === 0 ? `${on}.` : `${on}; ${counted(staying)} ${staying === 1 ? 'stays' : 'stay'} to fix: ${sorts}.`
}
