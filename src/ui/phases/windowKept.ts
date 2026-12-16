import { create } from 'zustand'
import { browserKey, savedFields, saveJson } from '../../store/browserMemory'
import type { Point } from '../kit'

/**
 * THE PHASES' WINDOW AS A PERSON LEFT IT: in sight or put away by its x, and where they moved it. It is the
 * screen's, not the drawing's: ONE answer for every drawing, kept in this browser, so a reload, another view and
 * another drawing find the window as it was left. This file alone reads and writes the key; the host that draws
 * the window (./PhaseBar.tsx), the chip that stays while it is away (./ChipSeat.tsx), the view's word to the stage's room
 * and the commands read the store.
 *
 * The key holds `{ away, at }`. `at` is where a person moved the window: its top left corner from the stage's, in
 * px; null at its first place. The two are kept apart: a window put away comes back where it stood. A place is
 * kept as it was told, never as it is shown (a narrower stage shows it further in and rewrites nothing).
 * Anything else in the key reads as in sight, at its first place.
 */
const KEY = browserKey('phasesWindow.v1')

interface Kept {
  away: boolean
  at: Point | null
}

function placeKept(at: unknown): Point | null {
  const { x, y } = (typeof at === 'object' && at !== null ? at : {}) as Partial<Point>
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null
}

function kept(): Kept {
  const saved = savedFields(KEY)
  return { away: saved?.away === true, at: placeKept(saved?.at) }
}

export const usePhasesWindow = create<Kept>(kept)

function keep(change: Partial<Kept>): void {
  const was = usePhasesWindow.getState()
  const now = { ...was, ...change }
  if (now.away === was.away && now.at?.x === was.at?.x && now.at?.y === was.at?.y) return
  usePhasesWindow.setState(now)
  saveJson(KEY, now)
}

/** The x: the window goes, and the chip stays in a corner of the stage. */
export function putWindowAway(): void {
  keep({ away: true })
}

/** The chip, the command, the open tab pressed, and whatever is drawn IN the window (a name typed, a question, the first card). */
export function showWindow(): void {
  keep({ away: false })
}

/** The end of a move: where a person put the window, in px from the stage's top left corner; null: its first place again. */
export function placeWindow(at: Point | null): void {
  keep({ at })
}
