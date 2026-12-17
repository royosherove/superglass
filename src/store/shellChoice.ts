import { useSyncExternalStore } from 'react'
import { browserKey, savedChoice, saveText } from './browserMemory'

/**
 * Which of the window's two interfaces is in use: the classic UI (`full`) or the simple one, UI-v2 (`lean`).
 * It is a person's own choice and not the drawing's: this browser keeps it under one key. A browser that keeps
 * nothing of the app, a first run, starts in the simple UI. One that keeps something of the app and no choice
 * of an interface stays in the classic UI: it ran the app when that was the only start, and no update puts
 * another interface on a person's screen.
 *
 * Nothing is read as this file loads. The page's start says when (`startShell`, from `boot()`): by then a
 * tutorial's practice session has begun, whose page keeps nothing of the browser's, so a tutorial is always in
 * the classic UI. And nothing listens for a choice made in another window: a tab that is open keeps the
 * interface it has until it is loaded anew or switched itself.
 */

const KEY = browserKey('shell')
const SHELLS = ['full', 'lean'] as const
export type Shell = (typeof SHELLS)[number]

let inUse: Shell = 'full'
/** Who draws by the choice: told whenever it changes. */
const readers = new Set<() => void>()

export function onShellChange(reader: () => void): () => void {
  readers.add(reader)
  return () => readers.delete(reader)
}

/** Whether the simple UI (UI-v2) is in use. */
export function leanInUse(): boolean {
  return inUse === 'lean'
}

/** `leanInUse` for a component: drawn again when the choice changes. */
export function useLeanInUse(): boolean {
  return useSyncExternalStore(onShellChange, leanInUse)
}

function putInUse(shell: Shell): void {
  if (shell === inUse) return
  inUse = shell
  for (const reader of [...readers]) reader()
}

/** A person's choice: kept in this browser, then in use. */
export function chooseShell(shell: Shell): void {
  saveText(KEY, shell)
  putInUse(shell)
}

/**
 * The interface the page will start in, asked without laying it: what the address asks for, for this load
 * alone; else what this browser keeps; else the simple UI at a first run and the classic UI otherwise. Asked
 * with no word of the address it says which interface is this browser's own. Nothing is written and nothing is
 * put in use: the start does both by this answer (`startShell`), so the two cannot differ.
 */
export function shellAtStart(asked: string | null, firstRun = false): Shell {
  return SHELLS.find((shell) => shell === asked) ?? savedChoice(KEY, SHELLS, firstRun ? 'lean' : 'full')
}

/**
 * Puts the interface the page starts in (`shellAtStart`) in use. The address is never kept.
 *
 * A first run is in the simple UI and keeps that choice at once, the one write of the start. As a person works
 * the app keeps other things in this browser, so without that write the second load would find keys of the app
 * and no choice of an interface, and would fall back to the classic UI. Where the browser refuses the write,
 * a first run is in the simple UI all the same.
 */
export function startShell(asked: string | null, firstRun = false): void {
  if (firstRun) saveText(KEY, 'lean')
  putInUse(shellAtStart(asked, firstRun))
}
