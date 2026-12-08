import { create } from 'zustand'
import { useRun } from '../../factory'
import { runStandsAtStop } from '../../factory/breakStop'
import { browserKey, savedFields, saveJson } from '../../store/browserMemory'
import { useRunDebug } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import type { Point } from '../kit'

/**
 * THE WATCH WINDOW AS A PERSON LEFT IT: wanted or put away by its x, where they moved it, and folded or whole. It is the screen's,
 * not the drawing's: ONE answer for every drawing, kept in this browser (the phases' window's way,
 * ../phases/windowKept.ts), so the next stop, a reload and another tab find it as it was left. This file alone
 * reads and writes the key; the part that draws the window (./WatchWindow.tsx) and its two commands
 * (./commands.ts) read the store, and ask here whether the window is on the page (`watchInSight`).
 *
 * The key holds `{ away, at }`. `at` is where a person moved the window: its top left corner from the stage's, in
 * px; null at its first place. The two are kept apart: a window put away comes back where it stood. A place is
 * kept as it was told, never as it is shown. ANYTHING ELSE IN THE KEY READS AS AWAY, at its first place: the
 * window comes when a person asks for it, so a browser that never asked has none.
 *
 * FOLDED BY ITS CONTROL (the window is then its name and the piece of work, and stands off what it lay on), the
 * key holds `folded: true` beside the two, AND ONLY WHILE THE WINDOW IS FOLDED: whole, the key says `{ away, at }`
 * and no more. Anything else there reads as whole.
 */
const KEY = browserKey('watchWindow.v1')

interface Kept {
  away: boolean
  at: Point | null
  folded: boolean
}

function placeKept(at: unknown): Point | null {
  const { x, y } = (typeof at === 'object' && at !== null ? at : {}) as Partial<Point>
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null
}

function kept(): Kept {
  const saved = savedFields(KEY)
  return { away: saved?.away !== false, at: placeKept(saved?.at), folded: saved?.folded === true }
}

export const useWatchWindow = create<Kept>(kept)

function keep(change: Partial<Kept>): void {
  const was = useWatchWindow.getState()
  const now = { ...was, ...change }
  if (now.away === was.away && now.at?.x === was.at?.x && now.at?.y === was.at?.y && now.folded === was.folded) return
  useWatchWindow.setState(now)
  const { folded, ...whole } = now
  saveJson(KEY, folded ? { ...whole, folded } : whole)
}

/** "Watch this stop": the window comes, at this stop and at every later one, WHOLE: who asks to watch a stop is shown its rows. */
export function showWatch(): void {
  keep({ away: false, folded: false })
}

/** The x and "Put the watch window away": the window goes, and stays away until it is asked for. */
export function putWatchAway(): void {
  keep({ away: true })
}

/** The end of a move: where a person put the window, in px from the stage's top left corner; null: its first place again. */
export function placeWatch(at: Point | null): void {
  keep({ at })
}

/** The control in the window's head: folded, the window is its name and the piece of work; unfolded, every row is back. Its place is not touched. */
export function foldWatch(folded: boolean): void {
  keep({ folded })
}

/** Where the window may be on the page at all: in the AI factory interface, shown, with nobody presenting and no picture or film being made. */
function mayShow(): boolean {
  const ui = useUI.getState()
  return ui.appMode === 'factory' && ui.showUI && !ui.presenting && !ui.exporting
}

/**
 * A run stands at its stop AND DOES NOT PLAY: what the window waits for. For the first frames of a play the
 * playhead still stands at the stop (four to five, read on a built copy): the window does not stay for them.
 */
export function pausedAtStop(): boolean {
  return runStandsAtStop() && !useRun.getState().playing
}

/**
 * WHETHER THE WINDOW IS ON THE PAGE NOW, the ONE reading of it, for the part that draws it and for its commands:
 * there it may be, a person wants it, and a run is paused at its stop. From the frame the run plays until it
 * stands at its next stop it is false.
 */
export function watchInSight(): boolean {
  return mayShow() && !useWatchWindow.getState().away && pausedAtStop()
}

/**
 * Hears everything `watchInSight` reads. The run's store AND the stop's: on the way to the next pause the run is
 * sought before the stop is written, so the run's alone would answer too early.
 */
export function hearsWatchInSight(heard: () => void): () => void {
  const offs = [useRun, useRunDebug, useUI, useWatchWindow].map((store) => store.subscribe(heard))
  return () => offs.forEach((off) => off())
}
