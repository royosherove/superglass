import { useSyncExternalStore } from 'react'
import { areDefaults, DEFAULT_GESTURES, give, read } from '../../pointer/gestures'
import type { Action, Gesture, Gestures } from '../../pointer/gestures'
import { browserKey, removeItem, savedFields, saveJson } from '../../store/browserMemory'

/**
 * A person's own table of gestures (src/pointer/gestures.ts), as this browser keeps it. It is theirs and not the
 * drawing's: no file, no export, no agent and nothing of the page's API reads or sets it, so a drawing opened
 * by someone else is moved by their own ways.
 */

const KEY = browserKey('pointer')

let inUse: Gestures | null = null
/** Who draws the table: told whenever Settings, its one writer, changes it. */
const readers = new Set<() => void>()

/**
 * The table in use: the ONE reader for the stage, the status bar, the shortcuts sheet and Settings. It is asked
 * at every press, so the browser's memory is read once and the table is kept after that.
 */
export function gesturesInUse(): Gestures {
  inUse ??= read(savedFields(KEY))
  return inUse
}

/** Tells a reader of the table whenever it changes; the answer ends the telling. */
export function onGesturesChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** The table in use, for a component that says it: drawn again when the table changes. */
export function useGestures(): Gestures {
  return useSyncExternalStore(onGesturesChange, gesturesInUse)
}

/**
 * What this browser keeps of a table: the table while it differs from the defaults, and nothing once it does
 * not, whether "Reset this tab to defaults" or a choice made by hand brought them back.
 */
function keep(gestures: Gestures): void {
  if (areDefaults(gestures)) removeItem(KEY)
  else saveJson(KEY, gestures)
}

/** The table from now on: kept, the stage asks at its next press, and whoever says the table is told. */
function put(gestures: Gestures): void {
  inUse = gestures
  keep(gestures)
  for (const reader of [...readers]) reader()
}

/**
 * Gives an action a gesture, at once, and keeps the new table in this browser. Answers the other actions that
 * moved to make room for it.
 */
export function chooseGesture(action: Action, gesture: Gesture): Action[] {
  const given = give(gesturesInUse(), action, gesture)
  if (given.gestures !== gesturesInUse()) put(given.gestures)
  return given.moved
}

/** Back to the defaults: nothing is kept in this browser any more. */
export function resetGestures(): void {
  put(DEFAULT_GESTURES)
}
