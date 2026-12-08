import type { Extension } from './format'

/**
 * The one list of extensions a process has, and what was taken out of it and can be put back. The tab fills it
 * from the server's shelf or from its own; the server fills it from the workspace's folder. Everything else
 * reads it: what is taken in (`./taking.ts`), File, Extensions, the card that asks.
 *
 * Pure: no React, no DOM. Module state, one copy in each process.
 */

export interface Known {
  id: string
  /** The extension as the door read it; null for a file that did not pass. */
  extension: Extension | null
  /** For a file that did not pass the door: its first fault, one sentence. */
  fault?: string
  /** Whether an earlier state is kept that "Put back" would bring back. */
  canPutBack?: boolean
  /** Whether a state that a put back replaced is kept ahead, which "Newer" would bring back. */
  canPutNewer?: boolean
}

/** Something that was taken out and can still be put back, as its last state had it. */
export interface TakenOut {
  id: string
  kind: string
  name: string
  /** Whether it was added when it went; false for an offer that was withdrawn. */
  accepted: boolean
}

let list: readonly Known[] = []
let out: readonly TakenOut[] = []
const listeners = new Set<() => void>()
let look: () => void = () => {}

/**
 * For a process whose shelf can change behind its back (the server's: a file laid in the workspace's folder by
 * hand): `looks` is asked before the list is read from now on, and lays it anew where the shelf holds something
 * else. A tab gives none: its list follows the news.
 */
export function lookBeforeKnown(looks: () => void): void {
  look = looks
}

/** What this process knows, in the order its shelf lists it. The same array until the list changes. */
export function known(): readonly Known[] {
  look()
  return list
}

export function knownById(id: string): Known | undefined {
  return known().find((entry) => entry.id === id)
}

/** What was taken out of the list and can be put back. */
export function takenOut(): readonly TakenOut[] {
  look()
  return out
}

/** Lays a new list, with what was taken out of it, in place of the old one and tells whoever listens. */
export function setKnown(next: readonly Known[], gone: readonly TakenOut[] = []): void {
  list = [...next]
  out = [...gone]
  for (const listener of [...listeners]) listener()
}

/** Tells after every change of the list. Answers what stops it. */
export function onKnownChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
