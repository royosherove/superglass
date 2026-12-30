/** The words of the commands that write a drawing in another notation (./writeAs.ts): each stands here once, where the View menu and a browser case read it too. */

/** The submenu of the View menu that holds the four, under "Icon set". */
export const NOTATION_MENU = 'Notation'

/** The words of the operation `setNotation` that a person has a command for: the services of AWS come back by "none". */
export type WrittenAs = 'c4' | 'threat' | 'plain' | 'none'

interface WriteAsWords {
  title: string
  /** What the notation is called: the command's row in the submenu, and the first words of what is said after a turn. */
  row: string
  hint: string
  /** What the list of commands finds the row by, beside its title. */
  keywords: string
}

export const WRITE_AS: Readonly<Record<WrittenAs, WriteAsWords>> = {
  c4: { title: 'Write as a C4 model', row: 'C4 model', hint: 'The same drawing with the shapes of C4', keywords: 'notation' },
  threat: { title: 'Write as a threat model', row: 'Threat model', hint: 'The same drawing with the shapes of a threat model', keywords: 'notation' },
  plain: { title: 'Write in plain shapes', row: 'Plain shapes', hint: 'The same drawing with plain shapes', keywords: 'notation' },
  none: { title: 'Write as it was before', row: 'As it was', hint: 'The same drawing with the shapes it had', keywords: 'notation' },
}

export const writeAsCommand = (to: WrittenAs): string => `notation.${to}`

/** Why a row is greyed. Where shapes are left out for a cause, the cause is said (`noneTurns`). */
export const NOTHING_TO_WRITE = { noShapes: 'The drawing has no shapes yet', already: 'The drawing is written so already', noTurned: 'No shape was written in another notation' }

/** What is said where the operation refuses: the two things that may stand in the way of a turn. */
export const WRITE_REFUSED = 'Nothing changed: a shape connected to itself would become a zone, or the file would grow too large.'

/**
 * Why shapes stay, in the words and the order of the operation's own answer (src/api/turnNotation.ts, which is
 * loaded only when a row runs; ./writeAs.test.ts holds the two together). A service of AWS that nothing names is
 * no cause here: no row asks for those.
 */
export const WHY_STAYS = {
  partner: 'no counterpart',
  figure: 'a figure, a picture or an outline of their own',
  away: 'the pack of what they were is not here',
  phases: 'turned, they would lose what they say of a later phase',
  later: 'turned, but for what they become in a later phase',
}
const CAUSES = ['partner', 'figure', 'away', 'phases'] as const

/** A shape that stays, as the table of notations answers it (`NotationLeft` of src/model/notations.ts): why, and the phase from which on where only that stays. */
interface Left {
  why: string
  from?: string
}

/** The causes of the shapes that stay: one by itself, several each with how many shapes it holds. */
function causesOf(left: readonly Left[]): string {
  const found = CAUSES.map((why) => ({ says: WHY_STAYS[why], count: left.filter((one) => one.why === why).length })).filter(({ count }) => count > 0)
  return found.map(({ says, count }) => (found.length === 1 ? says : `${says} (${count})`)).join('; ')
}

/** Why a row is greyed where every shape of the drawing would stay. */
export const noneTurns = (left: readonly Left[]): string => `No shape here turns: ${causesOf(left)}`

/** What a turn did. */
export interface Written {
  turned: number
  /** How many diagrams the drawing has. In a drawing of several, `turnedIn` of them hold a shape that turned. */
  diagrams: number
  turnedIn?: number
  /** How many were written so already. */
  stand: number
  /** The shapes that stay, and those of which only a later phase stays. */
  left: readonly Left[]
}

const several = (count: number, one: string, more = `${one}s`): string => `${count} ${count === 1 ? one : more}`

/** What is said once the drawing is written so; `undo`: the key of Undo as this machine writes it, in brackets. */
export function writtenSaid(to: WrittenAs, { turned, diagrams, turnedIn = 1, stand, left }: Written, undo: string): string {
  const whole = left.filter((one) => one.from === undefined)
  const later = left.length - whole.length
  const stays = [
    ...(whole.length > 0 ? [`${several(whole.length, 'stays as it is', 'stay as they are')}: ${causesOf(whole)}.`] : []),
    ...(later > 0 ? [`${later} ${WHY_STAYS.later}.`] : []),
  ]
  if (to === 'none') return [`${several(turned, 'shape is what it was', 'shapes are what they were')} again.`, ...stays].join(' ')
  return [
    `Notation: ${WRITE_AS[to].row}. ${turned} of ${several(turned + stand + whole.length, 'shape')}${diagrams > 1 ? ` in ${several(turnedIn, 'diagram')}` : ''} turned.`,
    ...(stand > 0 ? [`${several(stand, 'was', 'were')} written so already.`] : []),
    ...stays,
    `Undo${undo} brings the drawing back.`,
  ].join(' ')
}
