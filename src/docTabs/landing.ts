import type { ID } from '../model/types'
import { isFull, tabOf } from './tabs'
import type { Strip } from './tabs'

/**
 * THE ONE RULE OF WHERE AN OPENING LANDS: it never costs changes and it never asks. A diagram that is opened
 * takes the tab in front, unless that one has changes that are not saved: then it opens in a new tab beside
 * it. A person's own word ("New tab", Ctrl or Cmd and a click) always makes a tab. A diagram of the person's
 * own (a file, a recent diagram, a pasted one) gets a tab too, unless the one in front is blank: nothing is
 * drawn in it and it was never changed, so the opening takes its tab and no empty tab is left
 * (`wordForOwnDiagram`). A tutorial's practice drawing has no tabs: what is opened over it takes its tab, as
 * before there were tabs. With every tab taken an opening lands in front, and where a person's word asked
 * for a tab they are told why (`findsEveryTabTaken`).
 */

/** What a door said of the next opening: `'tab'` is "always a new tab"; null leaves it to the rule. */
export type Word = 'tab' | null

/**
 * What a door says of a diagram of the person's own that it opens: a tab of its own, unless the diagram in
 * front is blank. Of that one it says nothing, and the opening takes its tab as it takes any without changes.
 */
export function wordForOwnDiagram(frontIsBlank: boolean): Word {
  return frontIsBlank ? null : 'tab'
}

export interface Opening {
  /** The drawing that came onto the stage: `doc.id`. */
  drawing: ID
  word: Word
  /** The diagram that was in front has changes that are not saved, and is not empty. */
  frontHasChanges: boolean
  /** The diagram that was in front is a tutorial's practice drawing: nobody's work, so it keeps no tab. */
  frontIsPractice: boolean
  /** The drawing's tab was closed by a person earlier: it comes back in a tab of its own. */
  wasClosed: boolean
  /** How many diagrams inside shapes have a tab: they are counted with the tabs of drawings. */
  places: number
}

export type Landing =
  /** It takes the tab in front, as every opening did before there were tabs. */
  | { at: 'front' }
  /** It opens in a new tab beside the one in front. */
  | { at: 'new' }
  /** It is open in a tab already: that tab comes to the front. */
  | { at: 'open'; key: string }

/**
 * Whether an opening of a diagram that is not open yet makes a new tab beside the one in front. Asked without
 * the drawing where it is not on the stage yet: whoever speaks of the diagram that is about to leave asks it.
 */
export function landsBeside(strip: Strip, opening: Omit<Opening, 'drawing'>): boolean {
  if (opening.frontIsPractice) return false
  const besideIt = opening.word === 'tab' || opening.frontHasChanges || opening.wasClosed
  // With every tab taken there is no place beside: the opening lands in front, as it did before there were tabs.
  return besideIt && !isFull(strip, opening.places)
}

/**
 * Whether an opening that a person's word asked a tab for takes the tab in front, because every tab is taken.
 * The one landing a person is told of: it is not the one their word asked for.
 */
export function findsEveryTabTaken(strip: Strip, opening: Opening): boolean {
  return opening.word === 'tab' && !opening.frontIsPractice && isFull(strip, opening.places) && tabOf(strip, opening.drawing) === undefined
}

export function landingOf(strip: Strip, opening: Opening): Landing {
  const open = tabOf(strip, opening.drawing)
  if (open) return open.key === strip.front ? { at: 'front' } : { at: 'open', key: open.key }
  return landsBeside(strip, opening) ? { at: 'new' } : { at: 'front' }
}
