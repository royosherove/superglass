import type { ID } from '../../model/types'
import { useUI } from '../../store/uiStore'
import type { DialogId } from '../../store/uiStore'
import type { TabId } from './tabs'

/**
 * What the dialog of a shape's options remembers between two openings. THE PAGE'S, NEVER THE DRAWING'S: no
 * document, Undo step or saved file holds any of it, and a reload forgets it.
 */

/** The control that led out of the options to a window of its own: the part it stands in, its words, and which stop of the part it is. */
export interface Door {
  part: string
  words: string
  stop: number
}

/** What the options are about: the selected shapes, or the one selected connector. */
export interface Subject {
  of: 'shapes' | 'connector'
  ids: readonly ID[]
}

/** The options left by a door: what they were about, on which tab, and by which door, so that they can stand again as they were. */
interface Left {
  subject: Subject
  tab: TabId
  door: Door | null
}

/** The dialog's name in the app's one place for a dialog. */
export const OPTIONS: DialogId = 'shapeOptions'

/** The tab that an opening shows wherever it is there, whichever tab was shown last: a bar or a band of a Sankey is opened for its amounts. */
const OPENS_FIRST: TabId = 'amounts'

let lastTab: TabId | null = null
let askedTab: TabId | null = null
let left: Left | null = null

const sameIds = (a: readonly ID[], b: readonly ID[]): boolean => a.length === b.length && a.every((id, at) => id === b[at])

interface Selected {
  nodeIds: readonly ID[]
  edgeIds: readonly ID[]
}

/**
 * What the options of a selection are about: its shapes (connectors selected with them are no part of it: a drag
 * round several shapes takes the connectors between them), or one connector selected alone. Null where it has
 * neither: nothing, or several connectors alone.
 */
export function subjectOf({ nodeIds, edgeIds }: Selected): Subject | null {
  if (nodeIds.length > 0) return { of: 'shapes', ids: nodeIds }
  return edgeIds.length === 1 ? { of: 'connector', ids: edgeIds } : null
}

/** A selection is what the options are about and nothing else. */
export function isSubject({ nodeIds, edgeIds }: Selected, { of, ids }: Subject): boolean {
  const [same, none] = of === 'shapes' ? [nodeIds, edgeIds] : [edgeIds, nodeIds]
  return none.length === 0 && sameIds(same, ids)
}

/**
 * THE ONE WAY IN FOR CODE: opens the options of the selected shapes, or of the one selected connector, at a tab
 * where one is asked for. The dialog is always about the whole selection, so connectors selected with the shapes
 * are let go first. Nothing where the selection has no options (`subjectOf`).
 */
export function openShapeOptions(at: { tab?: TabId } = {}): void {
  const ui = useUI.getState()
  const subject = subjectOf(ui.selection)
  if (!subject) return
  if (!isSubject(ui.selection, subject)) ui.select({ nodeIds: [...subject.ids], edgeIds: [] })
  askedTab = at.tab ?? null
  left = null
  ui.openDialog(OPTIONS)
}

/** The tab to show at an opening, of those that are there: the one left by a door, the one asked for, the one that opens first, the one last shown, else the first. */
export function tabAtOpening(there: readonly TabId[]): TabId {
  const wanted = [left?.tab ?? null, askedTab, OPENS_FIRST, lastTab].find((tab) => tab !== null && there.includes(tab))
  return wanted ?? there[0]
}

/** A tab is shown: the next opening shows it again, unless it asks for another. The tab that opens first comes by itself and is not remembered, so the tab last shown of another shape stands. */
export function rememberTab(tab: TabId): void {
  if (tab !== OPENS_FIRST) lastTab = tab
  askedTab = null
}

/** The options are being left by a door for a window of its own. */
export function leftByDoor(subject: Subject, tab: TabId, door: Door | null): void {
  left = { subject, tab, door }
}

/** That window has closed: whether the options stand again (the selection is what it was when they were left). */
export function comesBack(): boolean {
  return left !== null && isSubject(useUI.getState().selection, left.subject)
}

/** The door the options were left by: the opening that follows puts the keyboard on it and never in the name. */
export function doorLeftBy(): Door | null {
  return left?.door ?? null
}

/** The options have closed: nothing brings them back by itself. */
export function forgetDoor(): void {
  left = null
}

/** Forgets everything, as when the page loads: for tests. */
export function forgetShapeOptions(): void {
  lastTab = null
  askedTab = null
  left = null
}
