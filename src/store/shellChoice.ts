import { useSyncExternalStore } from 'react'
import { browserKey, savedChoice, saveText } from './browserMemory'

/**
 * Which of the window's two interfaces is in use: the classic UI (`full`) or the simple one, UI-v2 (`lean`).
 * It is a person's own choice and not the drawing's: this browser keeps it under one key, and a browser that
 * keeps nothing gets the classic UI.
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
 * The interface the page starts in, and nothing is written: what the address asks for, for this load alone;
 * else what this browser keeps; else the classic UI.
 */
export function startShell(asked: string | null): void {
  const named = SHELLS.find((shell) => shell === asked)
  putInUse(named ?? savedChoice(KEY, SHELLS, 'full'))
}
