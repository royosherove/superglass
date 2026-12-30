import { firstFewSaid, saidName } from '../drop/words'
import { MAX_MADE_TABS, MAX_TABS } from './tabs'

/**
 * Every word of the diagrams' tabs, once. The app's own word is "tab"; the strip is "Open
 * diagrams" for speech, as the views' is "Views" and the side panel's "Side panel".
 */

export const STRIP_NAME = 'Open diagrams'

export const FAMILY_TITLE = 'Go to an open diagram'

export const TITLE = {
  new: 'New tab',
  duplicate: 'Duplicate tab',
  close: 'Close tab',
  next: 'Next tab',
  previous: 'Previous tab',
  openInTab: 'Open diagram in a new tab',
  closeOthers: 'Close other tabs',
  closeRight: 'Close tabs to the right',
  pin: 'Pin tab',
  unpin: 'Unpin tab',
} as const

/** The menu of one tab: its name for speech, and its row that closes the tab it was opened on. */
export const TAB_MENU = { name: 'Tab options', close: 'Close' } as const

/** The list of the open tabs that a field finds by name: its button at the end of the strip, its field, its rows. */
export const LIST = {
  button: 'Find an open tab',
  field: 'Name of a tab',
  rows: 'Open tabs',
  none: 'No open tab has that name.',
  lit: 'in front',
  within: (drawing: string): string => `in ${saidName(drawing, 'its drawing')}`,
} as const

/** How many of the open tabs the list shows. */
export const tabsCounted = (shown: number, open: number): string => (shown === open ? `${open} tabs` : `${shown} of ${open} tabs`)

/** What "Duplicate tab" makes, said with it in the list of commands. */
export const DUPLICATE_HINT = 'A copy of this diagram in a new tab, as a diagram of its own'

/** Said where the copy of a workspace diagram stays a drawing of this browser: `why` is the workspace's own sentence. */
export const copyNotSaved = (why: string): string => `The copy was not saved to the workspace: ${why}`

export const goToTitle = (n: number): string => `Go to tab ${n}`

export const KEYWORDS = {
  new: 'tab another second diagram beside open blank empty plus add several multiple',
  duplicate: 'tab copy clone twin another second file diagram',
  close: 'tab shut remove leave diagram cross',
  next: 'tab switch other diagram right forward cycle',
  previous: 'tab switch other diagram left back cycle',
  go: 'tab switch other diagram number',
  openInTab: 'tab load file import browse document json beside another',
  closeOthers: 'tab shut remove leave all but this except rest diagram',
  closeRight: 'tab shut remove leave after following rest diagram',
  pin: 'tab keep hold stick left first narrow diagram',
  unpin: 'tab release free loose diagram',
} as const

/** Where an opening lands, said at the foot of the examples, on "+" and with "New tab". */
export function landingRule(mod: string): string {
  return (
    'An example or a new diagram takes this tab, unless this one has changes that are not saved: then it opens in a new tab. ' +
    'A file, a recent or a pasted diagram opens in a new tab, unless this one is empty and unchanged. ' +
    `${mod} and a click: always a new tab.`
  )
}

/** Where an opening lands over a tutorial's practice drawing, which is nobody's work and has no tabs: said in the rule's places. */
export const LANDING_IN_PRACTICE = 'A diagram you open takes the place of this practice drawing, which is not kept.'

/** How many tabs there can be, of drawings and of diagrams inside shapes together: said wherever one more cannot be made. */
const MOST_ARE_OPEN = `${MAX_TABS} tabs are open, the most there can be`

/** Why a command of the tabs cannot run, without a full stop: a greyed row says it. */
export const WHY_NOT = {
  oneTab: 'Only one diagram is open',
  noneToRight: 'No tab to the right can be closed',
  othersPinned: 'The other tabs are pinned',
  pinned: 'This tab is pinned already',
  notPinned: 'This tab is not pinned',
  full: `${MOST_ARE_OPEN}: close one first`,
  practice: 'A practice drawing has no tabs',
  noSuchTab: (n: number): string => `There is no tab ${n}`,
} as const

/** Why a diagram inside a shape gets no tab of its own, without a full stop: a greyed row says it. */
export const WHY_NO_PLACE = {
  full: WHY_NOT.full,
  noDiagram: 'This shape has no diagram inside',
  linked: 'This shape opens a linked diagram, which is not inside it',
  atTop: 'Select one shape: the diagram inside it gets the tab',
} as const

/**
 * Said where a press on the tab of a diagram inside a shape brought its drawing to the front and the stage
 * could not go on into the diagram: the drawing came as the workspace has it now, without a shape that opens it.
 */
export const noShapeOpens = (name: string): string => `${saidName(name, 'That diagram')} is no longer inside a shape of this drawing.`

const staysWhile = (cause: string, first: string): string => `${cause}, so the view stays where it is. ${first}, then press the tab again.`

/**
 * Said where a press on the tab of a diagram inside a shape, on its cross or on the tab of its drawing moved
 * nothing: the cause, and what to do first. Of the three causes that are not in the person's hand at the press.
 */
export const VIEW_STAYS = {
  playing: staysWhile('A run is playing', 'Stop the run'),
  typing: staysWhile('A name is being typed', 'Finish the name'),
  presenting: staysWhile('You are presenting', 'Stop presenting'),
} as const

/** Said of an opening that asked for a tab of its own and took the one in front, since every tab is taken. */
export const EVERY_TAB_TAKEN = `${MOST_ARE_OPEN}, so this diagram took the tab in front.`

/**
 * Said once of the diagrams that an agent made and that got no tab of their own, by how many they are: it names
 * no diagram and nobody.
 */
export const moreMade = (count: number): string =>
  `${count === 1 ? 'One more new diagram is' : `${count} more new diagrams are`} in the workspace. New tabs open ${MAX_MADE_TABS} at a time: visit or close a tab to make room.`

/** Where the changes of a closed diagram are: how every sentence of a closing ends. */
const ARE_KEPT = 'are kept: File, Recent diagrams.'

const severalClosed = (closed: number, whose: string): string => `${closed} diagrams are closed. ${whose} ${ARE_KEPT}`

/**
 * Said of a tab closed with changes: of one by its name, and of several closed while that message still stood
 * together, by how many they are.
 */
export const closedWithChanges = (name: string, closed = 1): string =>
  closed === 1 ? `${saidName(name, 'A diagram')} is closed. Its changes ${ARE_KEPT}` : severalClosed(closed, 'Their changes')

/**
 * Said once of several tabs that one press closed, where `changed` of them (one at the least) had changes: how
 * many are closed, and of how many the changes are kept.
 */
export const closedSeveral = (closed: number, changed: number): string =>
  severalClosed(closed, changed === closed ? 'Their changes' : `The changes of ${changed === 1 ? 'one' : changed}`)

/**
 * Why a tab that was open before the page was loaded anew is not open again: the browser no longer has its
 * diagram, the workspace no longer has it, or the workspace did not answer when it was asked.
 */
export type NotAgain = 'browser' | 'workspace' | 'unanswered'

/** Why, of what its sentence has named: `lacked` is "it" or "them" after the diagrams' names, "its diagram" or "their diagrams" after a count of tabs. */
const WHY_NOT_AGAIN: Record<NotAgain, (lacked: string) => string> = {
  browser: (lacked) => `this browser no longer has ${lacked}`,
  workspace: (lacked) => `the workspace no longer has ${lacked}`,
  unanswered: () => 'the workspace did not answer',
}

/** One reason's sentence of the diagrams that it names (`names`, each as it is said): three at the most, and then how many more. */
const namedNotAgain = (reason: NotAgain, names: readonly string[]): string =>
  `${firstFewSaid(names, (name) => name)} ${names.length === 1 ? 'is' : 'are'} not open again: ${WHY_NOT_AGAIN[reason](names.length === 1 ? 'it' : 'them')}.`

/** One reason's sentence of the tabs whose diagrams it cannot name, by how many they are. */
const countedNotAgain = (reason: NotAgain, tabs: number): string =>
  `${tabs === 1 ? 'One tab is' : `${tabs} tabs are`} not open again: ${WHY_NOT_AGAIN[reason](tabs === 1 ? 'its diagram' : 'their diagrams')}.`

/**
 * Said once as a page begins without some of the tabs that were open before it, of each of them why (`why`): one
 * sentence for each reason, which names the diagrams of its tabs. `names`: tab by tab, the name the browser
 * remembered the tab's diagram by. A name is a person's words: it is said as a sentence says a file's name. A tab
 * that was remembered without a name, or by one that shows nothing, is counted in a sentence of its own.
 */
export function notOpenAgain(why: readonly NotAgain[], names: readonly (string | undefined)[] = []): string {
  const sentences = (Object.keys(WHY_NOT_AGAIN) as NotAgain[]).flatMap((reason) => {
    const said = why.flatMap((each, tab) => (each === reason ? [saidName(names[tab] ?? '', '')] : []))
    const named = said.filter((name) => name !== '')
    const unnamed = said.length - named.length
    return [...(named.length > 0 ? [namedNotAgain(reason, named)] : []), ...(unnamed > 0 ? [countedNotAgain(reason, unnamed)] : [])]
  })
  return sentences.join(' ')
}

export const shownAsKept = (name: string): string =>
  `${saidName(name, 'This diagram')} is shown as this browser kept it: the workspace did not answer.`

/**
 * Said where a workspace diagram comes back to the front without the Undo and Redo steps that its tab kept: its
 * file holds another drawing by now, and the steps would undo into one that is no longer there.
 */
export const undoStartsAgain = (name: string): string =>
  `${saidName(name, 'This diagram')} changed in the workspace while you were on another tab. Undo starts again.`

/**
 * Said where a door brought a diagram as the workspace has it and its tab held changes of its own that are not
 * laid over that version: where those are.
 */
export const shownAsWorkspaceHas = (name: string): string =>
  `${saidName(name, 'This diagram')} is shown as the workspace has it, and your own version, with the changes that were never saved there, is kept: File, Recent diagrams, the row marked “not saved”.`

/**
 * Said to a person who was asked before the page was left, and stayed: the diagrams behind the one in front (one
 * at the least) whose changes would have gone with it. `key`: how Save is typed, in brackets after a space, or nothing.
 */
export const onlyOnThisPage = (names: readonly string[], key: string): string =>
  `Only this page keeps the changes of ${firstFewSaid(names, (name) => saidName(name, 'a diagram'))}: open ${names.length === 1 ? 'it' : 'each'} and save it to a file${key}.`

export const closeLabel = (name: string): string => `Close ${saidName(name, 'this diagram')}`

/** Where a tab's diagram is kept, for its tooltip. */
export const KEPT = {
  noChanges: 'No changes that are not saved.',
  inFront: 'Changes are not saved to a file. This browser keeps them.',
  onList: 'Changes are not saved to a file. This browser keeps them: File, Recent diagrams.',
  pageOnly: 'Changes are not saved to a file, and are kept only until this page is reloaded or closed. Save it to a file.',
  workspace: 'The workspace has every change.',
} as const

/** Said of a pinned tab after where its diagram is kept: in its tooltip, and to a screen reader. */
export const PINNED = 'Pinned.'

/** How the pointer renames a tab's diagram: said in every tab's tooltip. */
export const RENAME_BY_DOUBLE_CLICK = 'Double-click to rename.'

/** What the keyboard does on the strip: said in every tab's tooltip. */
export const STRIP_KEYS = 'On the strip: Left and Right go to the next tab, Delete closes it.'

export const goesToIt = (key: string): string => `${key} goes to it.`
