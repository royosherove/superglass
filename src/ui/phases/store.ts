import { create } from 'zustand'
import type { ID } from '../../model/types'
import { showWindow } from './windowKept'

/**
 * What the phases' bar is doing just now, and nothing else: THE BAR'S, NEVER THE DRAWING'S. No document, Undo
 * step or saved file holds any of this; the phase in hand itself is `useUI.phaseAt`.
 *
 * WHAT IS DRAWN IN THE WINDOW BRINGS THE WINDOW: the first card, the field of a name and the question before a
 * removal stand in it, so asking for one shows a window that was put away (./windowKept.ts).
 */

/** Which control the keyboard is asked onto: the phases to choose from, the chip's "Show phases", the window's grip (the arrows move the window from it), a field of a selection. */
export type BarControl = 'phases' | 'show' | 'grip' | 'comesIn' | 'goneFrom'

/** The two fields of a selection, "Comes in with" and "Gone from". */
export type Mark = Extract<BarControl, 'comesIn' | 'goneFrom'>

/** The class of each field's row in the options (./marks.tsx): the app's road to a field of the options finds the row by it. */
export const MARK_ROW: Record<Mark, string> = { comesIn: 'ph-mark-comes-in', goneFrom: 'ph-mark-gone-from' }

/** A phase that "+" made and that can still be taken back whole. */
export interface Fresh {
  phase: ID
  /** What was in hand before the press: a phase, or null for all phases at once. */
  before: ID | null
}

interface BarState {
  /** The drawing whose first card is up: the words under the bar after phases were first added to it. */
  card: ID | null
  /** The phase whose name is being typed. */
  renaming: ID | null
  /** The phase that "+" made, for as long as the step of its press is open (./actions.ts closes it: `keepFresh`, `takeBackFresh`). */
  fresh: Fresh | null
  /** The phase whose removal is being asked. */
  removing: ID | null
  /** The control the keyboard is asked onto, until the bar has put it there. */
  keyboard: BarControl | null
  /** Before a room, after the last phase: the closing slide is up (./walk.ts). */
  closing: boolean
}

export const usePhaseBar = create<BarState>(() => ({ card: null, renaming: null, fresh: null, removing: null, keyboard: null, closing: false }))

/** Puts the closing slide of a walk before a room up, or takes it down. */
export function showClosing(closing: boolean): void {
  if (usePhaseBar.getState().closing !== closing) usePhaseBar.setState({ closing })
}

/** Puts the first card up for a drawing, by its id; null takes it down. */
export function showFirstCard(card: ID | null): void {
  if (card !== null) showWindow()
  if (usePhaseBar.getState().card !== card) usePhaseBar.setState({ card })
}

export function rename(renaming: ID | null): void {
  if (renaming !== null) showWindow()
  usePhaseBar.setState({ renaming })
}

/** Asks for the name of the phase that "+" made just now. */
export function nameFresh(fresh: Fresh): void {
  rename(fresh.phase)
  usePhaseBar.setState({ fresh })
}

/** The phase that "+" made is a phase like any other from here. Answers what was fresh, null where nothing was. */
export function freshSettled(): Fresh | null {
  const { fresh } = usePhaseBar.getState()
  if (fresh) usePhaseBar.setState({ fresh: null })
  return fresh
}

export function askRemoval(removing: ID | null): void {
  if (removing !== null) showWindow()
  usePhaseBar.setState({ removing })
}

/** Puts the keyboard on the window, or on the chip's picker while the window is away (neither is reached by Tab): the arrows go on from there. */
export function keyboardOnBar(keyboard: BarControl = 'phases'): void {
  usePhaseBar.setState({ keyboard })
}

/** The bar has put the keyboard where it was asked. */
export function keyboardServed(): void {
  usePhaseBar.setState({ keyboard: null })
}
